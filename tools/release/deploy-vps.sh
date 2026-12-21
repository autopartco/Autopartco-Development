#!/usr/bin/env bash
# Despliega el backend en el VPS (Hostinger, api.autopartco.co) sin cortar el servicio (blue/green).
#
# Uso:
#   bash tools/release/deploy-vps.sh [REF]        despliega REF (def. origin/main)
#   bash tools/release/deploy-vps.sh rollback     vuelve a la imagen anterior (:prev) con la misma secuencia
#
# Variables:
#   VPS_HOST (obligatoria; en CI sale del secreto VPS_HOST), VPS_USER (def. root), SSH_KEY (ruta opcional a la llave)
#   SSH_STRICT  StrictHostKeyChecking (def. accept-new; el workflow usa yes con known_hosts fijo)
#   Con VPS_USER distinto de root (usuario deploy de tools/release/vps/setup-deploy-user.sh), nginx se toca solo
#   con `sudo -n /usr/local/sbin/autopartco-upstream`, instalado por root y fuera del alcance de ese usuario.
#   IMAGE_TAR   ruta a la imagen ya construida (docker save | gzip). Sin ella se construye en el VPS.
#   DRY_RUN=1   imprime los comandos remotos sin ejecutarlos
#   OBSERVE_SECONDS (def. 60)  duración de la fase gradual
#
# Secuencia (docs/architecture/PLAN-despliegue-sin-corte.md):
#   1 imagen → 2 arranque en la ranura libre → 3 lista + humo → 4 tráfico gradual (3:1) → 5 todo a la nueva
#   → 6 drenaje y parada de la vieja → 7 registro (active-slot, :prev, :current).
# Si algo falla antes del paso 6, la ranura vieja sigue sirviendo: se restaura el upstream y se borra la nueva.
#
# Mientras el VPS no tenga /opt/autopartco/active-slot (tarea 5 del plan sin hacer), usa el despliegue
# anterior con reinicio (run.sh), para no romper los releases.
set -euo pipefail

MODE="deploy"
REF="origin/main"
case "${1:-}" in
  rollback) MODE="rollback" ;;
  "") ;;
  *) REF="$1" ;;
esac

VPS_HOST="${VPS_HOST:?define VPS_HOST (IP o hostname del VPS)}"
VPS_USER="${VPS_USER:-root}"
OBSERVE_SECONDS="${OBSERVE_SECONDS:-60}"
BASE=/opt/autopartco
BIN="$BASE/bin"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SSH_OPTS=(-o BatchMode=yes -o "StrictHostKeyChecking=${SSH_STRICT:-accept-new}" -o ServerAliveInterval=15 -o ConnectTimeout=20)
if [ "$VPS_USER" = "root" ]; then
  UPSTREAM="$BIN/upstream.sh"
else
  UPSTREAM="sudo -n /usr/local/sbin/autopartco-upstream"
fi
[ -n "${SSH_KEY:-}" ] && SSH_OPTS+=(-i "$SSH_KEY")

log() { printf '[%s] %s\n' "$(date +%H:%M:%S)" "$*"; }

# remote <cmd>: ejecuta en el VPS. Con DRY_RUN solo lo imprime.
remote() {
  if [ "${DRY_RUN:-}" = "1" ]; then printf '  [remoto] %s\n' "$*"; return 0; fi
  ssh "${SSH_OPTS[@]}" "$VPS_USER@$VPS_HOST" "$@"
}
# remote_q <cmd>: como remote, pero en DRY_RUN devuelve éxito y una salida de ejemplo.
remote_q() {
  if [ "${DRY_RUN:-}" = "1" ]; then printf '  [remoto] %s\n' "$*" >&2; echo "${DRY_VALUE:-}"; return 0; fi
  ssh "${SSH_OPTS[@]}" "$VPS_USER@$VPS_HOST" "$@"
}
# push <local> <remoto>: copia un archivo por stdin, sin CR (un checkout en Windows puede dejar CRLF).
push() {
  if [ "${DRY_RUN:-}" = "1" ]; then printf '  [copia] %s -> %s\n' "$1" "$2"; return 0; fi
  tr -d '\r' < "$1" | ssh "${SSH_OPTS[@]}" "$VPS_USER@$VPS_HOST" "cat > '$2'"
}

redacted_logs() {
  remote "docker logs --tail 40 '$1' 2>&1 | grep -viE 'password|secret|key|token' | cut -c1-200" >&2 || true
}

# ---------------------------------------------------------------------------------------------------------
# Imagen
# ---------------------------------------------------------------------------------------------------------
load_image() {
  local tag="$1"
  if [ -n "${IMAGE_TAR:-}" ]; then
    [ -f "$IMAGE_TAR" ] || { echo "IMAGE_TAR no existe: $IMAGE_TAR" >&2; exit 1; }
    log "1/7 Cargando imagen $tag en el VPS"
    if [ "${DRY_RUN:-}" = "1" ]; then
      printf '  [copia] %s | docker load\n' "$IMAGE_TAR"
    else
      local loaded
      loaded="$(ssh "${SSH_OPTS[@]}" "$VPS_USER@$VPS_HOST" 'gunzip | docker load' < "$IMAGE_TAR" | sed -n 's/^Loaded image: //p' | tail -1)"
      [ -n "$loaded" ] || { echo "docker load no informó la imagen" >&2; exit 1; }
      remote "docker tag '$loaded' '$tag'"
    fi
  else
    log "1/7 Construyendo imagen $tag en el VPS (sin IMAGE_TAR)"
    if [ "${DRY_RUN:-}" = "1" ]; then
      printf '  [copia] git archive %s backend | tar en %s/src\n' "$REF" "$BASE"
    else
      git archive "$REF" backend | remote "rm -rf $BASE/src && mkdir -p $BASE/src && tar -x -C $BASE/src"
    fi
    remote "cd $BASE/src/backend && docker build -q -t '$tag' --label commit=$SHA . >/dev/null"
  fi
}

# ---------------------------------------------------------------------------------------------------------
# Despliegue anterior (reinicio con run.sh), solo mientras el VPS no está preparado para blue/green
# ---------------------------------------------------------------------------------------------------------
legacy_deploy() {
  log "VPS sin $BASE/active-slot: despliegue con reinicio (habrá un corte breve)"
  load_image "autopartco-backend:$SHA"
  remote "set -e
    docker tag autopartco-backend autopartco-backend:prev 2>/dev/null || true
    docker tag 'autopartco-backend:$SHA' autopartco-backend"
  log "Reiniciando contenedor"
  remote "$BASE/run.sh >/dev/null"
  for _ in $(seq 1 36); do
    if remote "curl -fsS -m 5 http://127.0.0.1:8081/actuator/health | grep -q '\"UP\"'"; then
      log "OK: $SHA en producción"
      remote 'docker image prune -f >/dev/null'
      exit 0
    fi
    sleep 5
  done
  echo "Health check falló; volviendo a la imagen anterior" >&2
  redacted_logs autopartco-backend
  remote "docker image inspect autopartco-backend:prev >/dev/null 2>&1 && docker tag autopartco-backend:prev autopartco-backend && $BASE/run.sh >/dev/null" || true
  exit 1
}

# ---------------------------------------------------------------------------------------------------------
# Blue/green
# ---------------------------------------------------------------------------------------------------------
NEW_SLOT=""; OLD_SLOT=""; NEW_PORT=""; OLD_PORT=""; UPSTREAM_TOUCHED=0

abort() {
  local reason="$1"
  echo "ERROR: $reason. Revirtiendo; la ranura $OLD_SLOT sigue sirviendo." >&2
  [ -n "$NEW_SLOT" ] && redacted_logs "autopartco-backend-$NEW_SLOT"
  if [ "$UPSTREAM_TOUCHED" = "1" ]; then
    remote "$UPSTREAM $OLD_PORT" || echo "No se pudo restaurar el upstream: revisar a mano $UPSTREAM $OLD_PORT" >&2
  fi
  [ -n "$NEW_SLOT" ] && remote "$BIN/slot.sh stop $NEW_SLOT 5" || true
  exit 1
}

wait_ready() {
  local port="$1" name="$2"
  for _ in $(seq 1 60); do
    if [ "${DRY_RUN:-}" = "1" ]; then remote "curl readiness :$port"; return 0; fi
    if remote "curl -fsS -m 5 http://127.0.0.1:$port/actuator/health/readiness | grep -q '\"UP\"'"; then
      return 0
    fi
    # Si el contenedor murió (puerto inválido, OOM, variable faltante) no tiene sentido esperar más.
    if [ "$(remote_q "docker inspect -f '{{.State.Running}}' '$name' 2>/dev/null || echo false")" != "true" ]; then
      return 1
    fi
    sleep 3
  done
  return 1
}

smoke() {
  local port="$1"
  remote "curl -fsS -m 10 -o /dev/null http://127.0.0.1:$port/actuator/health \
    && curl -fsS -m 15 -o /dev/null http://127.0.0.1:$port/api/v1/marketplace/vehicles/makes"
}

bluegreen_deploy() {
  local image="$1"

  log "Instalando scripts de ranura en $BIN"
  remote "mkdir -p $BIN"
  push "$HERE/vps/slot.sh" "$BIN/slot.sh"
  remote "chmod 755 $BIN/slot.sh"
  if [ "$VPS_USER" = "root" ]; then
    push "$HERE/vps/upstream.sh" "$BIN/upstream.sh"
    remote "chmod 755 $BIN/upstream.sh"
  fi

  OLD_SLOT="$(DRY_VALUE=blue remote_q "cat $BASE/active-slot")"
  case "$OLD_SLOT" in blue) NEW_SLOT=green ;; green) NEW_SLOT=blue ;; *) echo "active-slot inválido: '$OLD_SLOT'" >&2; exit 1 ;; esac
  OLD_PORT="$(DRY_VALUE=8081 remote_q "$BIN/slot.sh port $OLD_SLOT")"
  NEW_PORT="$(DRY_VALUE=8082 remote_q "$BIN/slot.sh port $NEW_SLOT")"
  log "Ranura activa: $OLD_SLOT (:$OLD_PORT) → nueva: $NEW_SLOT (:$NEW_PORT)"

  # La ranura vieja debe estar sirviendo: si no, no hay a quién volver y esto no sería un cambio sin corte.
  smoke "$OLD_PORT" || { echo "La ranura activa $OLD_SLOT no responde; se aborta sin tocar nada." >&2; exit 1; }

  log "2/7 Arrancando $NEW_SLOT con $image"
  remote "$BIN/slot.sh stop $NEW_SLOT 5"   # restos de un despliegue a medias
  remote "$BIN/slot.sh start $NEW_SLOT '$image'" || abort "no arrancó el contenedor $NEW_SLOT"

  log "3/7 Esperando readiness y pruebas de humo en :$NEW_PORT"
  wait_ready "$NEW_PORT" "autopartco-backend-$NEW_SLOT" || abort "la ranura $NEW_SLOT no quedó lista en 180 s"
  smoke "$NEW_PORT" || abort "falló la prueba de humo en :$NEW_PORT"
  # Arrancó con prioridad de CPU baja para no frenar a la que atiende; antes de recibir tráfico pasa a la normal.
  remote "$BIN/slot.sh promote $NEW_SLOT" || abort "no se pudo subir la prioridad de CPU de $NEW_SLOT"

  log "4/7 Tráfico gradual 3:1 durante ${OBSERVE_SECONDS}s"
  UPSTREAM_TOUCHED=1
  remote "$UPSTREAM $NEW_PORT $OLD_PORT" || abort "nginx rechazó el upstream gradual"
  local waited=0
  while [ "$waited" -lt "$OBSERVE_SECONDS" ]; do
    [ "${DRY_RUN:-}" = "1" ] && break
    sleep 10; waited=$((waited + 10))
    smoke "$NEW_PORT" || abort "la ranura $NEW_SLOT falló durante la fase gradual"
  done

  log "5/7 Todo el tráfico a $NEW_SLOT"
  remote "$UPSTREAM $NEW_PORT" || abort "nginx rechazó el upstream final"
  remote "curl -fsS -m 10 -o /dev/null --resolve api.autopartco.co:443:127.0.0.1 https://api.autopartco.co/actuator/health" \
    || abort "la API no responde por nginx tras el cambio"

  log "6/7 Registrando $NEW_SLOT como activa"
  remote "echo $NEW_SLOT > $BASE/active-slot.tmp && mv -f $BASE/active-slot.tmp $BASE/active-slot"
  # Desde aquí la nueva es la activa: un fallo al apagar la vieja ya no se revierte.
  NEW_SLOT_DONE="$NEW_SLOT"; NEW_SLOT=""; UPSTREAM_TOUCHED=0

  log "6/7 Drenando y parando $OLD_SLOT (apagado ordenado)"
  local old_image
  old_image="$(DRY_VALUE=sha256:viejo remote_q "docker inspect -f '{{.Image}}' autopartco-backend-$OLD_SLOT 2>/dev/null || true")"
  remote "$BIN/slot.sh stop $OLD_SLOT 40" || echo "Aviso: no se pudo parar $OLD_SLOT; revisar a mano." >&2

  log "7/7 Etiquetas e imágenes"
  if [ -n "$old_image" ] && [ "$MODE" = "deploy" ]; then
    remote "docker tag '$old_image' autopartco-backend:prev" || true
  fi
  remote "docker tag '$image' autopartco-backend:current \
    && docker images autopartco-backend --format '{{.Tag}}' | grep -vxE 'current|prev' | xargs -r -I{} docker rmi 'autopartco-backend:{}' >/dev/null 2>&1; \
    docker image prune -f >/dev/null" || true

  log "OK: $SHA en producción en la ranura $NEW_SLOT_DONE, sin corte"
}

# ---------------------------------------------------------------------------------------------------------
if [ "$MODE" = "rollback" ]; then
  SHA="prev"
  remote "docker image inspect autopartco-backend:prev >/dev/null" || { echo "No hay imagen :prev para volver" >&2; exit 1; }
  log "Rollback a autopartco-backend:prev"
  remote "docker tag autopartco-backend:prev autopartco-backend:rollback"
  bluegreen_deploy "autopartco-backend:rollback"
  exit 0
fi

git rev-parse --verify -q "$REF" >/dev/null || { echo "REF no existe: $REF" >&2; exit 1; }
SHA="$(git rev-parse --short "$REF")"
log "Desplegando $REF ($SHA) en $VPS_HOST"

# Un fallo de SSH no es «no hay active-slot»: se reintenta y, si sigue sin respuesta clara, se aborta sin tocar nada.
# Antes, un SSH caído llevaba al despliegue con reinicio (con corte) en cuanto la conexión volvía.
MODE=""
for attempt in 1 2 3; do
  MODE="$(DRY_VALUE=yes remote_q "test -f $BASE/active-slot && echo yes || echo no" || true)"
  case "$MODE" in yes|no) break ;; esac
  log "Sin respuesta del VPS por SSH (intento $attempt/3)"
  [ "$attempt" -lt 3 ] && sleep 20
done
case "$MODE" in
  yes) ;;
  no) legacy_deploy ;;
  *) echo "ERROR: no hay conexión SSH con el VPS; no se cambió nada." >&2; exit 1 ;;
esac

load_image "autopartco-backend:$SHA"
bluegreen_deploy "autopartco-backend:$SHA"

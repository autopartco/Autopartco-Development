#!/bin/bash
# Ranuras blue/green del backend en el VPS (se instala en /opt/autopartco/bin/slot.sh).
#
#   slot.sh start <blue|green> <imagen>   levanta autopartco-backend-<ranura> con la imagen dada
#   slot.sh stop  <blue|green> [segundos] detiene con apagado ordenado (def. 40 s) y borra el contenedor
#   slot.sh port  <blue|green>            imprime el puerto local de la ranura (8081 | 8082)
#   slot.sh promote <blue|green>          sube la prioridad de CPU de la ranura a la normal (ya activa)
#
# Una ranura arranca con prioridad de CPU baja (--cpu-shares 256 frente a 1024): con 1 vCPU, la instancia que
# atiende tráfico tiene preferencia mientras la nueva arranca. Al quedar activa se promueve a 1024.
#
# Las variables salen de /opt/autopartco/backend.env igual que en run.sh: `set -a` + `-e NOMBRE`, porque
# hay valores multilínea que `--env-file` no admite. El puerto interno del contenedor es siempre 8081.
# La llave privada del JWT (RSA_PRIVATE_KEY_PEM) no va como variable, que se ve con `docker inspect`: se escribe en
# $BASE/secrets/jwt-private.pem (carpeta 700) y se monta de solo lectura en /run/secrets (S11).
set -euo pipefail

BASE="${AUTOPARTCO_BASE:-/opt/autopartco}"
ENV_FILE="$BASE/backend.env"
SLOT_MEMORY="${SLOT_MEMORY:-1200m}"

port_of() {
  case "$1" in
    blue) echo 8081 ;;
    green) echo 8082 ;;
    *) echo "ranura inválida: $1" >&2; exit 2 ;;
  esac
}

cmd="${1:-}"; slot="${2:-}"
[ -n "$cmd" ] && [ -n "$slot" ] || { echo "uso: slot.sh start|stop|port <blue|green> [...]" >&2; exit 2; }
port="$(port_of "$slot")"
name="autopartco-backend-$slot"

case "$cmd" in
  port)
    echo "$port"
    ;;
  promote)
    docker update --cpu-shares 1024 "$name" >/dev/null
    ;;
  stop)
    timeout="${3:-40}"
    if docker container inspect "$name" >/dev/null 2>&1; then
      docker stop -t "$timeout" "$name" >/dev/null || true
      docker rm -f "$name" >/dev/null 2>&1 || true
    fi
    ;;
  start)
    image="${3:?falta la imagen}"
    docker rm -f "$name" >/dev/null 2>&1 || true
    set -a; . "$ENV_FILE"; set +a
    names=$(grep -oE '^[A-Z][A-Z0-9_]*=' "$ENV_FILE" | tr -d '=' | sort -u)
    args=()
    for n in $names; do
      [ "$n" = RSA_PRIVATE_KEY_PEM ] && continue
      args+=(-e "$n")
    done
    secret_args=()
    if [ -n "${RSA_PRIVATE_KEY_PEM:-}" ]; then
      secrets="$BASE/secrets"
      install -d -m 700 "$secrets"
      tmp="$(mktemp "$secrets/.jwt-private.XXXXXX")"
      trap 'rm -f "$tmp"' EXIT
      printf '%s\n' "$RSA_PRIVATE_KEY_PEM" > "$tmp"
      # 444 dentro de una carpeta 700: en el host solo la lee el dueño; en el contenedor, el usuario app.
      chmod 444 "$tmp"
      mv -f "$tmp" "$secrets/jwt-private.pem"
      secret_args=(-v "$secrets/jwt-private.pem:/run/secrets/jwt-private.pem:ro"
        -e RSA_PRIVATE_KEY_PATH=file:/run/secrets/jwt-private.pem)
    fi
    # SERVER_PORT y JAVA_OPTS van al final para que ganen a backend.env: puerto interno fijo y heap acotado
    # al límite del contenedor (dos JVM a la vez en el VPS durante el cambio).
    docker run -d --name "$name" --restart unless-stopped \
      --memory "$SLOT_MEMORY" --memory-swap "$SLOT_MEMORY" \
      --cpu-shares "${SLOT_START_CPU_SHARES:-256}" \
      --label "autopartco.slot=$slot" \
      -p "127.0.0.1:$port:8081" \
      "${args[@]}" \
      "${secret_args[@]}" \
      -e SERVER_PORT=8081 \
      -e JAVA_OPTS="-XX:MaxRAMPercentage=70 -XX:+ExitOnOutOfMemoryError" \
      "$image" >/dev/null
    ;;
  *)
    echo "comando inválido: $cmd" >&2; exit 2
    ;;
esac

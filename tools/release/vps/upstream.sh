#!/bin/bash
# Reescribe el upstream de nginx del backend y recarga sin cortar conexiones
# (se instala en /opt/autopartco/bin/upstream.sh).
#
#   upstream.sh <puerto>                 todo el tráfico a ese puerto
#   upstream.sh <puerto_nuevo> <puerto_viejo>   fase gradual: 3/4 al nuevo, 1/4 al viejo
#
# Escribe de forma atómica /etc/nginx/autopartco/upstream.conf. Si `nginx -t` falla, restaura el anterior
# y sale con error sin recargar.
set -euo pipefail

CONF_DIR=/etc/nginx/autopartco
CONF="$CONF_DIR/upstream.conf"

valid_port() { [[ "$1" =~ ^808[12]$ ]] || { echo "puerto inválido: $1" >&2; exit 2; }; }

primary="${1:?falta el puerto}"
valid_port "$primary"
secondary="${2:-}"
[ -z "$secondary" ] || valid_port "$secondary"

mkdir -p "$CONF_DIR"
tmp="$(mktemp "$CONF_DIR/.upstream.XXXXXX")"
{
  echo "# Generado por /opt/autopartco/bin/upstream.sh: no editar a mano."
  echo "upstream autopartco_api {"
  if [ -n "$secondary" ]; then
    echo "    server 127.0.0.1:$primary weight=3 max_fails=3 fail_timeout=10s;"
    echo "    server 127.0.0.1:$secondary weight=1 max_fails=3 fail_timeout=10s;"
  else
    echo "    server 127.0.0.1:$primary max_fails=3 fail_timeout=10s;"
  fi
  echo "    keepalive 32;"
  echo "}"
} > "$tmp"
chmod 644 "$tmp"

backup=""
if [ -f "$CONF" ]; then
  backup="$CONF.bak"
  cp -p "$CONF" "$backup"
fi
mv -f "$tmp" "$CONF"

if ! nginx -t >/dev/null 2>&1; then
  echo "nginx -t falló; restaurando el upstream anterior" >&2
  if [ -n "$backup" ]; then mv -f "$backup" "$CONF"; else rm -f "$CONF"; fi
  exit 1
fi
nginx -s reload

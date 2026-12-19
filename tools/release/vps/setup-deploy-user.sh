#!/bin/bash
# Prepara el VPS para desplegar sin root (S3 del plan de saneamiento). Ejecutar UNA vez, como root, en el VPS:
#
#   bash setup-deploy-user.sh "<llave pública ssh-ed25519 del workflow>"
#
# Deja:
#   - usuario `deploy` sin contraseña, con la llave dada como única forma de entrar;
#   - `deploy` en el grupo docker (necesario para cargar imágenes y mover ranuras; el grupo docker sigue siendo
#     equivalente a root en la máquina, pero el acceso SSH directo como root deja de hacer falta);
#   - /opt/autopartco y backend.env (600) propiedad de `deploy`;
#   - el script de nginx instalado como root en /usr/local/sbin/autopartco-upstream, que `deploy` solo puede
#     ejecutar con sudo (valida los puertos 8081/8082) y no puede modificar.
# Después: en GitHub, variable de repositorio VPS_USER=deploy y, ya probado un despliegue, `PermitRootLogin no`.
set -euo pipefail

[ "$(id -u)" = "0" ] || { echo "Ejecutar como root" >&2; exit 1; }
PUBKEY="${1:?falta la llave pública del workflow}"
[[ "$PUBKEY" =~ ^ssh-(ed25519|rsa)\  ]] || { echo "La llave debe empezar por ssh-ed25519 o ssh-rsa" >&2; exit 1; }

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BASE=/opt/autopartco

id deploy >/dev/null 2>&1 || useradd --create-home --shell /bin/bash deploy
passwd -l deploy >/dev/null
usermod -aG docker deploy

install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
printf '%s\n' "$PUBKEY" > /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys

install -d -o deploy -g deploy "$BASE" "$BASE/bin"
chown -R deploy:deploy "$BASE"
[ -f "$BASE/backend.env" ] && chmod 600 "$BASE/backend.env"

install -m 755 -o root -g root "$HERE/upstream.sh" /usr/local/sbin/autopartco-upstream
rm -f "$BASE/bin/upstream.sh"

SUDOERS=/etc/sudoers.d/autopartco-deploy
printf 'deploy ALL=(root) NOPASSWD: /usr/local/sbin/autopartco-upstream\n' > "$SUDOERS.tmp"
chmod 440 "$SUDOERS.tmp"
visudo -cf "$SUDOERS.tmp" >/dev/null
mv -f "$SUDOERS.tmp" "$SUDOERS"

echo "Listo. Probar desde fuera: ssh deploy@<host> 'docker ps >/dev/null && sudo -n -l'"

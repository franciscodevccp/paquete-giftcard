#!/usr/bin/env bash
# Ejecuta la semilla en la DEMO (docs/operacion/despliegue.md, «Semilla»). Lo llama
# scripts/sembrar-demo.sh con la versión desplegada:
#
#   bash /srv/giftcard/versiones/<version>/docker/demo/sembrar-en-servidor.sh <version>
#
# Recibe por la entrada dos líneas: el correo y la contraseña de la cuenta del administrador. Así no
# quedan en la línea de comandos ni en archivos. Construye la imagen de la semilla de la versión, que
# reutiliza las capas de la construcción, la ejecuta una vez y la borra.
set -euo pipefail

VERSION=${1:?Uso: sembrar-en-servidor.sh <version>}
BASE=/srv/giftcard
FUENTE=$BASE/versiones/$VERSION
cd "$BASE"

if [ "$(sed -n 's/^VERSION=//p' .env)" != "$VERSION" ]; then
  echo "La versión $VERSION no es la desplegada: la semilla usa la versión desplegada." >&2
  exit 1
fi

IFS= read -r SEMILLA_ADMINISTRADOR_CORREO
IFS= read -r SEMILLA_ADMINISTRADOR_CLAVE
export SEMILLA_ADMINISTRADOR_CORREO SEMILLA_ADMINISTRADOR_CLAVE VERSION

echo "Construyendo la imagen de la semilla de la versión $VERSION"
docker build --quiet --file "$FUENTE/docker/Dockerfile" --target semilla \
  --tag "giftcard-demo-semilla:$VERSION" "$FUENTE" > /dev/null
trap 'docker image rm "giftcard-demo-semilla:$VERSION" > /dev/null 2>&1 || true' EXIT

echo "Ejecutando la semilla"
docker compose --file "$BASE/compose.yml" --profile semilla run --rm -T semilla < /dev/null

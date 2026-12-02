#!/usr/bin/env bash
# Despliega una versión en la DEMO (docs/operacion/despliegue.md). Lo llama scripts/desplegar-demo.sh
# después de subir el código a /srv/giftcard/versiones/<version>:
#
#   bash /srv/giftcard/versiones/<version>/docker/demo/desplegar-en-servidor.sh <version> [--ensayar-falla]
#
# Construye las imágenes, respalda la base, aplica las migraciones, cambia de versión y comprueba
# /api/salud. Si la versión nueva no queda sana, vuelve sola a la anterior. Con --ensayar-falla la
# versión nueva arranca con una configuración inválida, para ensayar esa vuelta atrás.
set -euo pipefail

VERSION=${1:?Uso: desplegar-en-servidor.sh <version> [--ensayar-falla]}
ENSAYO=${2:-}
BASE=/srv/giftcard
FUENTE=$BASE/versiones/$VERSION
cd "$BASE"

paso() { printf '\n== %s\n' "$*"; }
compose() { docker compose --file "$BASE/compose.yml" "$@"; }
sana() { curl --fail --silent --max-time 10 http://127.0.0.1:3070/api/salud > /dev/null; }

if [ ! -f .env ] || [ ! -f aplicacion.env ]; then
  echo "El servidor no está preparado. Ejecute primero, como root:" >&2
  echo "  bash $FUENTE/docker/demo/preparar-servidor.sh <dominio> <correo de soporte>" >&2
  exit 1
fi
ANTERIOR=$(sed -n 's/^VERSION=//p' .env)

paso "Construcción de la versión $VERSION"
docker build --file "$FUENTE/docker/Dockerfile" --target aplicacion \
  --tag "giftcard-demo:$VERSION" "$FUENTE"
docker build --file "$FUENTE/docker/Dockerfile" --target migraciones \
  --tag "giftcard-demo-migraciones:$VERSION" "$FUENTE"

paso "Configuración de Compose"
install -m 644 "$FUENTE/docker/demo/compose.yml" compose.yml
rm -rf postgres
cp -r "$FUENTE/docker/postgres" postgres

export VERSION

paso "Base de datos"
compose up --detach --wait db

paso "Respaldo previo"
respaldo="respaldos/$(date -u +%Y%m%dT%H%M%SZ)-antes-de-$VERSION.dump"
compose exec -T db pg_dump --username=postgres --format=custom giftcard > "$respaldo"
echo "Respaldo en $BASE/$respaldo"
# Se conservan los 10 respaldos previos más recientes. El respaldo diario completo es de T8.3.
ls -1t respaldos/*.dump | tail -n +11 | xargs --no-run-if-empty rm --

paso "Migraciones"
compose --profile migraciones run --rm migraciones

paso "Cambio de versión"
if [ "$ENSAYO" = "--ensayar-falla" ]; then
  echo "Ensayo de despliegue fallido: la versión nueva arranca con una configuración inválida."
  export ENTORNO_DE_LA_APLICACION=ensayo-de-falla
fi

if compose up --detach --wait --wait-timeout 120 app && sana; then
  sed -i "s/^VERSION=.*/VERSION=$VERSION/" .env
  paso "Versión $VERSION desplegada: /api/salud responde"
else
  paso "La versión $VERSION no quedó sana: se vuelve a la anterior"
  compose logs --tail 20 app || true
  if [ -z "$ANTERIOR" ]; then
    echo "No hay una versión anterior a la cual volver." >&2
    exit 1
  fi
  unset ENTORNO_DE_LA_APLICACION
  VERSION=$ANTERIOR compose up --detach --wait --wait-timeout 120 app
  if sana; then
    echo "Se volvió a la versión $ANTERIOR, y /api/salud responde." >&2
  else
    echo "ATENCIÓN: la versión anterior $ANTERIOR tampoco responde." >&2
  fi
  exit 1
fi

paso "Limpieza"
# Se conservan las tres últimas versiones subidas, con sus imágenes, para poder volver atrás.
for vieja in $(ls -1t versiones | tail -n +4); do
  [ "$vieja" = "$VERSION" ] && continue
  rm -rf "versiones/$vieja"
  docker image rm "giftcard-demo:$vieja" "giftcard-demo-migraciones:$vieja" > /dev/null 2>&1 || true
done
echo "Listo."

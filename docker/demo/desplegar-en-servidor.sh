#!/usr/bin/env bash
# Despliega una versión en la DEMO (docs/operacion/despliegue.md). Lo llama scripts/desplegar-demo.sh
# después de subir el código a /srv/giftcard/versiones/<version>:
#
#   bash /srv/giftcard/versiones/<version>/docker/demo/desplegar-en-servidor.sh <version> [--ensayar-falla]
#
# Construye las imágenes, respalda la base, aplica las migraciones, ejecuta la semilla, cambia de
# versión la aplicación y el proceso de trabajos, comprueba /api/salud e instala el temporizador del
# respaldo diario. Si la versión nueva no queda sana, vuelve sola a la anterior. Con --ensayar-falla
# la versión nueva arranca con una configuración inválida, para ensayar esa vuelta atrás.
set -euo pipefail

VERSION=${1:?Uso: desplegar-en-servidor.sh <version> [--ensayar-falla]}
ENSAYO=${2:-}
BASE=/srv/giftcard
FUENTE=$BASE/versiones/$VERSION
cd "$BASE"

paso() { printf '\n== %s\n' "$*"; }
compose() { docker compose --file "$BASE/compose.yml" "$@"; }
sana() { curl --fail --silent --max-time 10 http://127.0.0.1:3070/api/salud > /dev/null; }
# Agrega a .env una clave que una versión nueva necesita, si falta. Se genera aquí, en el servidor,
# y no sale de él. Las que ya existen no se tocan.
asegurar_clave() {
  if ! grep --quiet "^$1=" .env; then
    printf '%s=%s\n' "$1" "$(openssl rand -hex 32)" >> .env
    echo "Se generó $1 en $BASE/.env."
  fi
}
# Cuenta del administrador que crea la semilla (docs/operacion/despliegue.md, «Semilla»). Se genera
# aquí la primera vez, con una contraseña aleatoria que no sale del servidor, y después no se toca.
# El correo usa el dominio de correo de la DEMO, como preparar-servidor.sh.
asegurar_semilla() {
  [ -f semilla.env ] && return
  local dominio
  dominio=$(sed -n 's#^APP_URL=https://##p' aplicacion.env)
  if [ -z "$dominio" ]; then
    echo "Falta APP_URL en $BASE/aplicacion.env: no se puede generar semilla.env." >&2
    exit 1
  fi
  (
    umask 077
    printf 'SEMILLA_ADMINISTRADOR_CORREO=administrador@%s\nSEMILLA_ADMINISTRADOR_CLAVE=%s\n' \
      "${dominio#*.}" "$(openssl rand -hex 12)" > semilla.env
  )
  echo "Se generó $BASE/semilla.env con la cuenta del administrador (solo root puede leerlo)."
}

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
docker build --file "$FUENTE/docker/Dockerfile" --target semilla \
  --tag "giftcard-demo-semilla:$VERSION" "$FUENTE"

paso "Configuración de Compose"
install -m 644 "$FUENTE/docker/demo/compose.yml" compose.yml
# Scripts de respaldo y de restauración de la base, y el almacén de respaldos en el bucket, que
# respaldo.sh usa cuando existe su credencial (T8.3; docs/operacion/respaldo.md).
install -m 700 "$FUENTE/docker/demo/respaldar.sh" "$FUENTE/docker/demo/restaurar.sh" \
  "$FUENTE/docker/demo/respaldo.sh" .
install -m 644 "$FUENTE/docker/demo/compose.bucket.yml" compose.bucket.yml
rm -rf postgres
cp -r "$FUENTE/docker/postgres" postgres
# Clave del usuario de las colas de trabajo (T0.6).
asegurar_clave GIFTCARD_TRABAJOS_CLAVE
# Clave con que se cifran los respaldos de la base (T8.3). La persona guarda una copia en su gestor
# de secretos: sin ella, los respaldos no se pueden leer en otro servidor.
asegurar_clave RESPALDO_CLAVE
asegurar_semilla

export VERSION

paso "Base de datos"
compose up --detach --wait db
# Crea los usuarios que falten y les fija sus claves. Se repite en cada despliegue, porque la imagen
# corre el script de inicio solo con la base vacía. Se lee de la versión nueva, por la entrada.
compose exec -T db bash -s < "$FUENTE/docker/postgres/inicializar.sh"

paso "Respaldo previo"
respaldo="respaldos/$(date -u +%Y%m%dT%H%M%SZ)-antes-de-$VERSION.dump"
compose exec -T db pg_dump --username=postgres --format=custom giftcard > "$respaldo"
echo "Respaldo en $BASE/$respaldo"
# Se conservan los 10 respaldos previos más recientes, sin cifrar, para volver atrás rápido.
ls -1t respaldos/*.dump | tail -n +11 | xargs --no-run-if-empty rm --
# Además, un respaldo cifrado y verificado en el almacén de respaldos (T8.3), con la imagen nueva.
# Si no se puede respaldar, no se despliega.
bash "$BASE/respaldar.sh" manual

paso "Migraciones"
compose --profile migraciones run --rm migraciones

paso "Semilla"
# Agrega lo que falta y no toca lo que ya existe. Si falla, el despliegue se detiene aquí, antes de
# cambiar de versión.
compose --profile semilla run --rm -T semilla < /dev/null

paso "Cambio de versión"
if [ "$ENSAYO" = "--ensayar-falla" ]; then
  echo "Ensayo de despliegue fallido: la versión nueva arranca con una configuración inválida."
  export ENTORNO_DE_LA_APLICACION=ensayo-de-falla
fi

if compose up --detach --wait --wait-timeout 120 app worker && sana; then
  sed -i "s/^VERSION=.*/VERSION=$VERSION/" .env
  paso "Versión $VERSION desplegada: /api/salud responde y el proceso de trabajos está sano"
else
  paso "La versión $VERSION no quedó sana: se vuelve a la anterior"
  compose logs --tail 20 app worker || true
  if [ -z "$ANTERIOR" ]; then
    echo "No hay una versión anterior a la cual volver." >&2
    exit 1
  fi
  unset ENTORNO_DE_LA_APLICACION
  VERSION=$ANTERIOR compose up --detach --wait --wait-timeout 120 app || true
  # El proceso de trabajos también vuelve a la versión anterior. Si esa versión no lo trae (es
  # anterior a T0.6), se detiene.
  if docker run --rm --network none "giftcard-demo:$ANTERIOR" test -f trabajos.mjs; then
    VERSION=$ANTERIOR compose up --detach --wait --wait-timeout 120 worker || true
  else
    compose stop worker || true
  fi
  if sana; then
    echo "Se volvió a la versión $ANTERIOR, y /api/salud responde." >&2
  else
    echo "ATENCIÓN: la versión anterior $ANTERIOR tampoco responde." >&2
  fi
  exit 1
fi

paso "Respaldo diario"
# Temporizador que respalda la base cada día a las 02:00 de Chile (T8.3; docs/operacion/respaldo.md).
# Se instala o se actualiza solo después de un despliegue sano: usa la imagen de la versión
# desplegada, que trae el servicio de respaldo.
install -m 644 "$FUENTE/docker/demo/giftcard-respaldo.service" \
  "$FUENTE/docker/demo/giftcard-respaldo.timer" /etc/systemd/system/
systemctl daemon-reload
systemctl enable giftcard-respaldo.timer
systemctl restart giftcard-respaldo.timer
systemctl list-timers giftcard-respaldo.timer --no-pager

paso "Limpieza"
# Se conservan las tres últimas versiones subidas, con sus imágenes, para poder volver atrás.
for vieja in $(ls -1t versiones | tail -n +4); do
  [ "$vieja" = "$VERSION" ] && continue
  rm -rf "versiones/$vieja"
  docker image rm "giftcard-demo:$vieja" "giftcard-demo-migraciones:$vieja" \
    "giftcard-demo-semilla:$vieja" > /dev/null 2>&1 || true
done
echo "Listo."

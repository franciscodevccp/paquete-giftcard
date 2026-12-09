#!/usr/bin/env bash
# Respaldo cifrado de la base de la DEMO (docs/operacion/respaldo.md). Lo ejecuta cada día, a las
# 02:00 de Chile, el temporizador giftcard-respaldo.timer. El despliegue lo copia a /srv/giftcard.
# A mano, como root:
#
#   bash /srv/giftcard/respaldar.sh          # respaldo manual, por ejemplo antes de una mantención
#   bash /srv/giftcard/respaldar.sh diario   # lo que ejecuta el temporizador
#
# 1. Vuelca la base con el pg_dump del contenedor de la base: la misma versión del servidor, como
#    superusuario, con los dueños y los permisos de cada objeto.
# 2. Lee el volcado completo con pg_restore: uno truncado o dañado se detiene aquí.
# 3. Se lo entrega al servicio `respaldo` (src/respaldo.ts) con respaldo.sh, que elige el almacén de
#    respaldos. El servicio lo cifra, lo guarda, lo vuelve a leer para verificarlo y aplica la
#    retención.
#
# El volcado sin cifrar existe solo mientras corre el script, en una carpeta que solo root lee.
set -euo pipefail

TIPO=${1:-manual}
BASE=/srv/giftcard
cd "$BASE"

compose() { docker compose --file "$BASE/compose.yml" "$@"; }

case "$TIPO" in
  diario | manual) ;;
  *)
    echo "Uso: respaldar.sh [diario|manual]" >&2
    exit 2
    ;;
esac

install -d -m 700 respaldos
volcado=$(mktemp --tmpdir="$BASE/respaldos" .volcado-XXXXXX)
trap 'rm -f -- "$volcado"' EXIT

echo "== Volcado de la base"
compose exec -T db pg_dump --username=postgres --format=custom giftcard > "$volcado"

echo "== Lectura completa del volcado ($(stat --format=%s "$volcado") bytes)"
compose exec -T db pg_restore --file=/dev/null < "$volcado"

echo "== Cifrado, guardado y verificación del respaldo $TIPO"
bash "$BASE/respaldo.sh" guardar "$TIPO" < "$volcado"

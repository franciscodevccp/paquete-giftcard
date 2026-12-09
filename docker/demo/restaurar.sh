#!/usr/bin/env bash
# Restaura un respaldo en la base de la DEMO (docs/operacion/recuperacion.md). El despliegue
# lo copia a /srv/giftcard. Como root:
#
#   bash /srv/giftcard/restaurar.sh <nombre>                         # p. ej. 20261209T050000Z-diario
#   bash /srv/giftcard/restaurar.sh <nombre> --sin-respaldo-previo   # si la base actual no se puede volcar
#   bash /srv/giftcard/restaurar.sh respaldos/<archivo>.dump         # un volcado previo a un despliegue
#
# Los nombres de los respaldos cifrados los lista:
#
#   docker compose --file /srv/giftcard/compose.yml --profile respaldo run --rm -T respaldo listar
#
# Reemplaza la base completa por la del respaldo:
# 1. Descifra el respaldo y verifica su huella (un volcado .dump se usa tal cual), y lo lee completo
#    con pg_restore: uno truncado o dañado se detiene aquí, antes de tocar la base.
# 2. Pide confirmación y respalda la base actual (un respaldo manual), salvo --sin-respaldo-previo.
# 3. Detiene la aplicación y el proceso de trabajos, borra la base y la crea de nuevo desde el
#    respaldo, con sus dueños, sus permisos y sus propiedades.
# 4. Aplica las migraciones de la versión desplegada que el respaldo no tenga, levanta la aplicación
#    y el proceso de trabajos, y comprueba /api/salud.
set -euo pipefail

NOMBRE=${1:?Uso: restaurar.sh <nombre del respaldo o archivo .dump> [--sin-respaldo-previo]}
OPCION=${2:-}
BASE=/srv/giftcard
cd "$BASE"

paso() { printf '\n== %s\n' "$*"; }
compose() { docker compose --file "$BASE/compose.yml" "$@"; }
sana() { curl --fail --silent --max-time 10 http://127.0.0.1:3070/api/salud > /dev/null; }

if [ -n "$OPCION" ] && [ "$OPCION" != --sin-respaldo-previo ]; then
  echo "Opción desconocida: $OPCION. Uso: restaurar.sh <nombre del respaldo o archivo .dump> [--sin-respaldo-previo]" >&2
  exit 2
fi

install -d -m 700 respaldos
volcado=$(mktemp --tmpdir="$BASE/respaldos" .restauracion-XXXXXX)
trap 'rm -f -- "$volcado"' EXIT

if [[ "$NOMBRE" == *.dump ]]; then
  paso "Lectura del volcado $NOMBRE"
  if [ ! -f "$NOMBRE" ]; then
    echo "No existe el volcado $NOMBRE." >&2
    exit 2
  fi
  cp -- "$NOMBRE" "$volcado"
else
  paso "Descifrado y verificación del respaldo $NOMBRE"
  compose --profile respaldo run --rm -T respaldo leer "$NOMBRE" > "$volcado"
  echo "El respaldo se descifró completo y coincide con su huella."
fi
compose exec -T db pg_restore --file=/dev/null < "$volcado"
echo "pg_restore leyó el volcado completo ($(stat --format=%s "$volcado") bytes)."

respuesta=
read -r -p "Se reemplazará la base giftcard completa por la del respaldo $NOMBRE. Escriba RESTAURAR para continuar: " respuesta || true
if [ "$respuesta" != RESTAURAR ]; then
  echo "No se restauró nada." >&2
  exit 1
fi

if [ "$OPCION" = --sin-respaldo-previo ]; then
  paso "Sin respaldo de la base actual (--sin-respaldo-previo)"
else
  paso "Respaldo de la base actual"
  bash "$BASE/respaldar.sh" manual
fi

paso "Detención de la aplicación y del proceso de trabajos"
compose stop app worker

paso "Restauración de la base"
compose exec -T db psql --username=postgres --dbname=postgres --set=ON_ERROR_STOP=1 \
  --command='DROP DATABASE IF EXISTS giftcard WITH (FORCE)'
# --create crea la base como estaba: dueño, permisos y propiedades de la base, que un volcado
# restaurado sobre una base vacía no repone.
compose exec -T db pg_restore --username=postgres --dbname=postgres --create --exit-on-error \
  < "$volcado"

paso "Migraciones de la versión desplegada"
compose --profile migraciones run --rm migraciones

paso "Puesta en marcha"
compose up --detach --wait --wait-timeout 120 app worker
if sana; then
  echo "Restauración terminada: /api/salud responde con la base del respaldo $NOMBRE."
else
  echo "ATENCIÓN: la plataforma no responde después de restaurar. Revise: compose logs app worker" >&2
  exit 1
fi

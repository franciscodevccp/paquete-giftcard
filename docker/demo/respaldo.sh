#!/usr/bin/env bash
# Órdenes del servicio `respaldo` en el servidor de la DEMO (docs/operacion/respaldo.md): guardar,
# listar, verificar y leer. Lo usan respaldar.sh y restaurar.sh. El despliegue lo copia a
# /srv/giftcard. A mano, como root:
#
#   bash /srv/giftcard/respaldo.sh listar
#   bash /srv/giftcard/respaldo.sh verificar 20261209T050000Z-diario
#
# Elige el almacén de respaldos. Si existe la credencial del bucket (/srv/giftcard/gcs-respaldos.json),
# usa la carpeta `respaldos/` del bucket, con compose.bucket.yml; si no, el volumen `respaldos` del
# servidor.
set -euo pipefail

BASE=/srv/giftcard

archivos=(--file "$BASE/compose.yml")
if [ -f "$BASE/gcs-respaldos.json" ]; then
  archivos+=(--file "$BASE/compose.bucket.yml")
fi

exec docker compose "${archivos[@]}" --profile respaldo run --rm -T respaldo "$@"

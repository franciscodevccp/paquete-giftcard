#!/usr/bin/env bash
# Prepara el servidor para la DEMO (docs/operacion/despliegue.md, «Primera vez»). Se ejecuta una sola
# vez, como root, desde una versión ya subida al servidor:
#
#   bash /srv/giftcard/versiones/<version>/docker/demo/preparar-servidor.sh <dominio> <correo de soporte>
#
# Crea /srv/giftcard con sus secretos, publica el sitio en el nginx del servidor y pide el certificado
# de HTTPS con certbot, como en los demás sitios. Lo que ya existe no se toca: se puede repetir.
set -euo pipefail

DOMINIO=${1:?Uso: preparar-servidor.sh <dominio> <correo de soporte>}
CORREO_SOPORTE=${2:?Uso: preparar-servidor.sh <dominio> <correo de soporte>}
BASE=/srv/giftcard
AQUI=$(cd "$(dirname "$0")" && pwd)
DOMINIO_DE_CORREO=${DOMINIO#*.}

mkdir -p "$BASE/versiones" "$BASE/respaldos"
chmod 700 "$BASE"

# Secretos de 256 bits en hexadecimal: sirven también dentro de una URL de conexión.
secreto() { openssl rand -hex 32; }

if [ -f "$BASE/.env" ]; then
  echo "Los secretos ya existen en $BASE: no se tocan."
else
  umask 077
  clave_app=$(secreto)
  cat > "$BASE/.env" <<EOF
# Variables de Compose de la DEMO. Se generaron en el servidor y no se copian a ningún otro lugar.
VERSION=
POSTGRES_PASSWORD=$(secreto)
GIFTCARD_MIGRACIONES_CLAVE=$(secreto)
GIFTCARD_APP_CLAVE=$clave_app
GIFTCARD_TRABAJOS_CLAVE=$(secreto)
EOF
  cat > "$BASE/aplicacion.env" <<EOF
# Configuración de la aplicación en la DEMO (docs/07-arquitectura-y-stack.md, «Variables de entorno»).
# ENTORNO y VERSION_DE_LA_APLICACION los fija compose.yml.
APP_URL=https://$DOMINIO
NEXT_PUBLIC_NOMBRE_PLATAFORMA=Plataforma de gestión de tarjetas Gift Card
DATABASE_URL=postgresql://giftcard_app:$clave_app@db:5432/giftcard
BETTER_AUTH_SECRET=$(secreto)
BETTER_AUTH_URL=https://$DOMINIO
ALMACEN_PROVEEDOR=local
ALMACEN_RUTA_LOCAL=/datos/almacen
OCR_PROVEEDOR=ninguno
CORREO_PROVEEDOR=consola
CORREO_REMITENTE=Plataforma Gift Card <no-responder@$DOMINIO_DE_CORREO>
CORREO_SOPORTE=$CORREO_SOPORTE
DEMO_DOMINIOS_CORREO_PERMITIDOS=$DOMINIO_DE_CORREO
DEMO_TOPE_CORREOS_DIA=50
FIRMA_PROVEEDOR=ninguno
MONITOR_TOKEN=$(secreto)
EOF
  umask 022
  echo "Secretos generados en $BASE/.env y $BASE/aplicacion.env (solo root puede leerlos)."
fi

sitio=/etc/nginx/sites-available/$DOMINIO
if [ -f "$sitio" ]; then
  echo "El sitio $DOMINIO ya está en nginx: no se toca."
else
  sed "s/__DOMINIO__/$DOMINIO/g" "$AQUI/nginx.conf" > "$sitio"
  ln -s "$sitio" "/etc/nginx/sites-enabled/$DOMINIO"
  # Si la configuración no es válida, se retira el sitio para no afectar a los demás.
  if ! nginx -t; then
    rm -f "/etc/nginx/sites-enabled/$DOMINIO" "$sitio"
    echo "La configuración de nginx no es válida: se retiró el sitio." >&2
    exit 1
  fi
  systemctl reload nginx
  echo "Sitio $DOMINIO publicado en nginx."
fi

if certbot certificates 2>/dev/null | grep -q "Domains: $DOMINIO\$"; then
  echo "El certificado de $DOMINIO ya existe."
elif ! certbot --nginx --domains "$DOMINIO" --redirect --non-interactive; then
  # Let's Encrypt comprueba el dominio desde afuera. No se consulta el DNS del servidor: puede
  # recordar por varios minutos que el dominio no existía.
  echo "No se obtuvo el certificado. Revise que el DNS de $DOMINIO apunte a este servidor" \
    "y vuelva a ejecutar este script." >&2
  exit 1
fi

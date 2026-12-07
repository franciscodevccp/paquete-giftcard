#!/usr/bin/env bash
# Ejecuta la semilla en la DEMO (docs/operacion/despliegue.md, «Semilla»). La ejecuta la persona,
# desde la raíz del repositorio y en Git Bash, después de desplegar:
#
#   bash scripts/sembrar-demo.sh
#
# Pide el correo y la contraseña de la cuenta del administrador y los envía al servidor por la
# entrada de SSH: no quedan en la línea de comandos, en el historial ni en archivos. La semilla no
# toca lo que ya existe: si la cuenta ya existe, conserva su contraseña.
# El servidor es el alias SSH `vps2`, salvo que SERVIDOR_DEMO indique otro.
set -euo pipefail

SERVIDOR=${SERVIDOR_DEMO:-vps2}
BASE=/srv/giftcard

VERSION=$(ssh "$SERVIDOR" "sed -n 's/^VERSION=//p' $BASE/.env")
if [ -z "$VERSION" ]; then
  echo "No hay una versión desplegada en $SERVIDOR. Despliegue primero: bash scripts/desplegar-demo.sh" >&2
  exit 1
fi
echo "Semilla de la versión desplegada $VERSION en $SERVIDOR."

read -r -p 'Correo de la cuenta del administrador: ' correo
read -r -s -p 'Contraseña (no se muestra): ' clave
echo
read -r -s -p 'Repita la contraseña: ' repetida
echo
if [ -z "$correo" ] || [ -z "$clave" ]; then
  echo 'El correo y la contraseña son obligatorios. No se hizo nada.' >&2
  exit 1
fi
if [ "$clave" != "$repetida" ]; then
  echo 'Las contraseñas no coinciden. No se hizo nada.' >&2
  exit 1
fi
read -r -p "Si no existe, se creará la cuenta de demostración $correo, que no se puede desactivar. ¿Continuar? (s/n) " respuesta
if [ "$respuesta" != s ]; then
  echo 'No se hizo nada.'
  exit 1
fi

# printf es parte de bash: la contraseña no aparece en la lista de procesos.
printf '%s\n%s\n' "$correo" "$clave" |
  ssh "$SERVIDOR" "bash $BASE/versiones/$VERSION/docker/demo/sembrar-en-servidor.sh $VERSION"

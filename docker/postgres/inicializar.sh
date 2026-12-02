#!/usr/bin/env bash
# Crea los usuarios y las bases de la plataforma (docs/07-arquitectura-y-stack.md, «Base de datos»).
#
# Lo ejecuta la imagen oficial de PostgreSQL una sola vez, como superusuario, al iniciar un volumen
# vacío. Los usuarios se crean aquí y no en una migración porque llevan contraseña, y las
# contraseñas no se guardan en el repositorio: llegan por variables de entorno.
#
# - giftcard_migraciones: dueño de la base y del esquema; aplica las migraciones.
# - giftcard_app: usuario de la aplicación. Sus permisos los fija la primera migración.
#
# Con GIFTCARD_DESARROLLO=si (docker/compose.desarrollo.yml) también se crea la base de pruebas, y
# giftcard_migraciones puede crear bases, porque `prisma migrate dev` necesita una base sombra. En la
# DEMO y en producción no.
set -eo pipefail

: "${GIFTCARD_MIGRACIONES_CLAVE:?Falta la variable GIFTCARD_MIGRACIONES_CLAVE}"
: "${GIFTCARD_APP_CLAVE:?Falta la variable GIFTCARD_APP_CLAVE}"

if [ "${GIFTCARD_DESARROLLO:-no}" = si ]; then
  crear_bases=CREATEDB
else
  crear_bases=NOCREATEDB
fi

psql --set=ON_ERROR_STOP=1 --username="$POSTGRES_USER" --dbname=postgres \
  --set=crear_bases="$crear_bases" \
  --set=clave_migraciones="$GIFTCARD_MIGRACIONES_CLAVE" \
  --set=clave_app="$GIFTCARD_APP_CLAVE" <<'SQL'
CREATE ROLE giftcard_migraciones LOGIN :crear_bases PASSWORD :'clave_migraciones';
CREATE ROLE giftcard_app LOGIN PASSWORD :'clave_app';
CREATE DATABASE giftcard OWNER giftcard_migraciones;
SQL

if [ "${GIFTCARD_DESARROLLO:-no}" = si ]; then
  psql --set=ON_ERROR_STOP=1 --username="$POSTGRES_USER" --dbname=postgres \
    --command="CREATE DATABASE giftcard_pruebas OWNER giftcard_migraciones"
fi

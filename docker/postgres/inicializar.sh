#!/usr/bin/env bash
# Crea los usuarios y las bases de la plataforma (docs/07-arquitectura-y-stack.md, «Base de datos»).
#
# Lo ejecuta la imagen oficial de PostgreSQL una sola vez, como superusuario, al iniciar un volumen
# vacío. Los usuarios se crean aquí y no en una migración porque llevan contraseña, y las
# contraseñas no se guardan en el repositorio: llegan por variables de entorno.
#
# - giftcard_migraciones: dueño de las bases y del esquema; aplica las migraciones. CREATEDB le
#   permite a `prisma migrate dev` crear su base sombra.
# - giftcard_app: usuario de la aplicación. Sus permisos los fija la primera migración.
set -eo pipefail

: "${GIFTCARD_MIGRACIONES_CLAVE:?Falta la variable GIFTCARD_MIGRACIONES_CLAVE}"
: "${GIFTCARD_APP_CLAVE:?Falta la variable GIFTCARD_APP_CLAVE}"

psql --set=ON_ERROR_STOP=1 --username="$POSTGRES_USER" --dbname=postgres \
  --set=clave_migraciones="$GIFTCARD_MIGRACIONES_CLAVE" \
  --set=clave_app="$GIFTCARD_APP_CLAVE" <<'SQL'
CREATE ROLE giftcard_migraciones LOGIN CREATEDB PASSWORD :'clave_migraciones';
CREATE ROLE giftcard_app LOGIN PASSWORD :'clave_app';
CREATE DATABASE giftcard OWNER giftcard_migraciones;
CREATE DATABASE giftcard_pruebas OWNER giftcard_migraciones;
SQL

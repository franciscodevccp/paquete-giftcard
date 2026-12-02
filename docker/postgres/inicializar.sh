#!/usr/bin/env bash
# Crea los usuarios y las bases de la plataforma (docs/07-arquitectura-y-stack.md, «Base de datos»).
#
# Lo ejecuta la imagen oficial de PostgreSQL al iniciar un volumen vacío, y se puede repetir: solo
# crea lo que falta y vuelve a fijar las contraseñas. Así, `pnpm db:levantar` y cada despliegue de la
# DEMO (docker/demo/desplegar-en-servidor.sh) lo corren para agregar los usuarios nuevos a las bases
# que ya existen:
#
#   docker compose exec -T db bash -s < docker/postgres/inicializar.sh
#
# Los usuarios se crean aquí y no en una migración porque llevan contraseña, y las contraseñas no se
# guardan en el repositorio: llegan por variables de entorno.
#
# - giftcard_migraciones: dueño de la base y del esquema `public`; aplica las migraciones.
# - giftcard_app: usuario de la aplicación. Sus permisos los fijan las migraciones.
# - giftcard_trabajos: dueño solo del esquema `pgboss`, donde pg-boss guarda las colas.
#
# Con GIFTCARD_DESARROLLO=si (docker/compose.desarrollo.yml) también se crea la base de pruebas, y
# giftcard_migraciones puede crear bases, porque `prisma migrate dev` necesita una base sombra. En la
# DEMO y en producción no.
set -eo pipefail

: "${GIFTCARD_MIGRACIONES_CLAVE:?Falta la variable GIFTCARD_MIGRACIONES_CLAVE}"
: "${GIFTCARD_APP_CLAVE:?Falta la variable GIFTCARD_APP_CLAVE}"
: "${GIFTCARD_TRABAJOS_CLAVE:?Falta la variable GIFTCARD_TRABAJOS_CLAVE}"

if [ "${GIFTCARD_DESARROLLO:-no}" = si ]; then
  crear_bases=CREATEDB
else
  crear_bases=NOCREATEDB
fi

psql --set=ON_ERROR_STOP=1 --quiet --username="${POSTGRES_USER:-postgres}" --dbname=postgres \
  --set=crear_bases="$crear_bases" \
  --set=clave_migraciones="$GIFTCARD_MIGRACIONES_CLAVE" \
  --set=clave_app="$GIFTCARD_APP_CLAVE" \
  --set=clave_trabajos="$GIFTCARD_TRABAJOS_CLAVE" <<'SQL'
-- Al repetirse, PostgreSQL avisa lo que ya estaba hecho. Solo se muestran advertencias y errores.
SET client_min_messages = warning;
SELECT format('CREATE ROLE %I LOGIN', nombre)
  FROM unnest(ARRAY['giftcard_migraciones', 'giftcard_app', 'giftcard_trabajos']) AS nombre
  WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = nombre)
\gexec
ALTER ROLE giftcard_migraciones :crear_bases PASSWORD :'clave_migraciones';
ALTER ROLE giftcard_app PASSWORD :'clave_app';
ALTER ROLE giftcard_trabajos PASSWORD :'clave_trabajos';
-- Las migraciones crean el esquema de las colas a nombre de giftcard_trabajos.
GRANT giftcard_trabajos TO giftcard_migraciones;
SELECT 'CREATE DATABASE giftcard OWNER giftcard_migraciones'
  WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'giftcard')
\gexec
SQL

if [ "${GIFTCARD_DESARROLLO:-no}" = si ]; then
  psql --set=ON_ERROR_STOP=1 --quiet --username="${POSTGRES_USER:-postgres}" --dbname=postgres <<'SQL'
SELECT 'CREATE DATABASE giftcard_pruebas OWNER giftcard_migraciones'
  WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'giftcard_pruebas')
\gexec
SQL
fi

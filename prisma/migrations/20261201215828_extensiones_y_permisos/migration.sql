-- T0.2 · Extensiones y permisos de la base (J.13).
-- docs/04-modelo-de-datos.md («Extensiones de PostgreSQL») y docs/07-arquitectura-y-stack.md («Base de datos»).
--
-- La aplica giftcard_migraciones, dueño de la base y del esquema `public`. Los dos usuarios los crea
-- el script de inicio de la base (docker/postgres/inicializar.sh): llevan contraseña, y una migración
-- no puede llevarla.

-- Búsqueda de documentos y filtros de texto sin tildes ni errores de tipeo.
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Solo el dueño crea objetos en `public`. PostgreSQL 15 o superior ya lo hace así; se deja explícito
-- para que no dependa de cómo se creó la base.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO giftcard_app;

-- Nadie, salvo el dueño, crea tablas temporales.
DO $$
BEGIN
  EXECUTE format('REVOKE TEMPORARY ON DATABASE %I FROM PUBLIC', current_database());
END
$$;

-- En cada tabla y secuencia que creen las migraciones siguientes, la aplicación puede leer, insertar
-- y actualizar. No puede borrar filas: no hay borrado físico (J.13). Una tabla que necesite DELETE,
-- como las sesiones de Better Auth, lo recibe en su propia migración.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE ON TABLES TO giftcard_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO giftcard_app;

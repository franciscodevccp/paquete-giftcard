import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from '@/generated/prisma/client';

import { exigirBaseDePruebas } from './base-de-pruebas';

/**
 * Utilidades de la base de pruebas de integración. Usan el usuario de migraciones, dueño de las
 * tablas, porque el de la aplicación no puede vaciarlas (docs/07-arquitectura-y-stack.md).
 */

let dueno: PrismaClient | undefined;

/** Cliente con el usuario de migraciones, solo para preparar y vaciar la base de pruebas. */
export function clienteDueno(): PrismaClient {
  if (!dueno) {
    const url = process.env.DATABASE_URL_MIGRACIONES;
    if (!url) {
      throw new Error(
        'Falta DATABASE_URL_MIGRACIONES: las pruebas la reciben de vitest.config.mts.',
      );
    }
    exigirBaseDePruebas(url);
    dueno = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  }
  return dueno;
}

/**
 * Vacía todas las tablas de la base de pruebas, salvo el registro de migraciones, y reinicia sus
 * contadores, también las secuencias de los folios (como `folio_traspaso_seq`), que no pertenecen a
 * una columna. La base comprueba de nuevo su propio nombre antes de vaciar nada.
 */
export async function limpiarBase(): Promise<void> {
  await clienteDueno().$executeRaw`
    DO $$
    DECLARE
      tablas text;
      secuencia text;
    BEGIN
      IF right(current_database(), 8) <> '_pruebas' THEN
        RAISE EXCEPTION 'limpiarBase solo corre en una base de pruebas';
      END IF;
      SELECT string_agg(format('%I.%I', schemaname, tablename), ', ')
        INTO tablas
        FROM pg_tables
        WHERE schemaname = 'public' AND tablename <> '_prisma_migrations';
      IF tablas IS NOT NULL THEN
        EXECUTE 'TRUNCATE TABLE ' || tablas || ' RESTART IDENTITY CASCADE';
      END IF;
      FOR secuencia IN
        SELECT format('%I.%I', schemaname, sequencename) FROM pg_sequences WHERE schemaname = 'public'
      LOOP
        EXECUTE 'ALTER SEQUENCE ' || secuencia || ' RESTART';
      END LOOP;
    END
    $$`;
}

/** Cierra la conexión del usuario de migraciones. */
export async function desconectarDueno(): Promise<void> {
  await dueno?.$disconnect();
  dueno = undefined;
}

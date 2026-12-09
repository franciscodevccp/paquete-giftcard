import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';

import { db } from '@/server/db';

import { carrilDeLaCopia } from '../entorno-local.mts';
import { clienteDueno, desconectarDueno, limpiarBase } from './utilidades/base';

/**
 * Tabla creada solo para estas pruebas por el usuario de migraciones, como lo haría una migración.
 * Sobre ella, el usuario de la aplicación recibe los permisos por defecto de la primera migración.
 */
const TABLA = 'prueba_conexion';

/** La base de pruebas de esta copia: la de la copia principal o la de su carril. */
const BASE_DE_PRUEBAS = carrilDeLaCopia()?.baseDePruebas ?? 'giftcard_pruebas';

beforeAll(async () => {
  await clienteDueno().$executeRawUnsafe(
    `CREATE TABLE IF NOT EXISTS ${TABLA} (id bigserial PRIMARY KEY, texto text NOT NULL)`,
  );
});

beforeEach(async () => {
  await limpiarBase();
});

afterAll(async () => {
  await clienteDueno().$executeRawUnsafe(`DROP TABLE IF EXISTS ${TABLA}`);
  await desconectarDueno();
  await db.$disconnect();
});

async function insertar(texto: string): Promise<void> {
  await db.$executeRaw`INSERT INTO prueba_conexion (texto) VALUES (${texto})`;
}

async function leer(): Promise<{ id: bigint; texto: string }[]> {
  return db.$queryRaw`SELECT id, texto FROM prueba_conexion ORDER BY id`;
}

describe('BASE base de datos', () => {
  test('BASE escribe y lee en la base de pruebas con el usuario de la aplicación', async () => {
    await insertar('Rendición de prueba');

    const sesion = await db.$queryRaw<{ usuario: string; base: string }[]>`
      SELECT current_user AS usuario, current_database() AS base`;
    expect(sesion).toEqual([{ usuario: 'giftcard_app', base: BASE_DE_PRUEBAS }]);
    expect(await leer()).toEqual([{ id: 1n, texto: 'Rendición de prueba' }]);
  });

  test('J.13 el usuario de la aplicación no puede crear ni borrar tablas', async () => {
    await expect(
      db.$executeRawUnsafe('CREATE TABLE tabla_no_permitida (id integer)'),
    ).rejects.toThrow(/permission denied for schema public/);
    await expect(
      db.$executeRawUnsafe('CREATE TEMPORARY TABLE temporal_no_permitida (id integer)'),
    ).rejects.toThrow(/permission denied to create temporary tables/);
    await expect(db.$executeRawUnsafe(`DROP TABLE ${TABLA}`)).rejects.toThrow(
      /must be owner of table/,
    );
  });

  test('J.13 el usuario de la aplicación no puede borrar filas', async () => {
    await insertar('Registro histórico');

    await expect(db.$executeRawUnsafe(`DELETE FROM ${TABLA}`)).rejects.toThrow(
      /permission denied for table/,
    );
    await expect(db.$executeRawUnsafe(`TRUNCATE ${TABLA}`)).rejects.toThrow(
      /permission denied for table/,
    );
    expect(await leer()).toEqual([{ id: 1n, texto: 'Registro histórico' }]);
  });

  test('BASE la base tiene las extensiones unaccent y pg_trgm', async () => {
    const resultado = await db.$queryRaw<{ sinTildes: string; parecidas: boolean }[]>`
      SELECT unaccent('Rendición') AS "sinTildes", similarity('tarjeta', 'tarjetas') > 0.5 AS parecidas`;

    expect(resultado).toEqual([{ sinTildes: 'Rendicion', parecidas: true }]);
  });

  test('BASE limpiarBase vacía las tablas y reinicia los contadores', async () => {
    await insertar('uno');
    await insertar('dos');

    await limpiarBase();
    expect(await leer()).toEqual([]);

    await insertar('tres');
    expect(await leer()).toEqual([{ id: 1n, texto: 'tres' }]);
  });
});

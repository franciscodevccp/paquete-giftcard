import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { parse } from 'dotenv';
import { defineConfig } from 'vitest/config';

/**
 * Variables de las pruebas de integración: las de `.env.example`, con la base de pruebas en lugar
 * de la de desarrollo (docs/07-arquitectura-y-stack.md, «Pruebas»). `DATABASE_URL_PRUEBAS`,
 * `DATABASE_URL_MIGRACIONES_PRUEBAS` y `DATABASE_URL_TRABAJOS_PRUEBAS` permiten apuntar a otra base
 * de pruebas. Antes de correr, tests/integracion/preparar-base.ts comprueba que sea una base de
 * pruebas. Los archivos que guardan las pruebas van a una carpeta temporal, fuera del proyecto.
 */
const ejemplo = parse(readFileSync('.env.example', 'utf8'));
const entornoDePruebas = {
  ...ejemplo,
  DATABASE_URL: process.env.DATABASE_URL_PRUEBAS || ejemplo.DATABASE_URL_PRUEBAS,
  DATABASE_URL_MIGRACIONES:
    process.env.DATABASE_URL_MIGRACIONES_PRUEBAS || ejemplo.DATABASE_URL_MIGRACIONES_PRUEBAS,
  DATABASE_URL_TRABAJOS:
    process.env.DATABASE_URL_TRABAJOS_PRUEBAS || ejemplo.DATABASE_URL_TRABAJOS_PRUEBAS,
  ALMACEN_PROVEEDOR: 'local',
  ALMACEN_RUTA_LOCAL: join(tmpdir(), 'giftcard-almacen-pruebas'),
};

export default defineConfig({
  resolve: {
    // Usa los alias de tsconfig.json (`@/` apunta a `src/`).
    tsconfigPaths: true,
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unitarias',
          include: ['tests/unitarias/**/*.test.{ts,tsx}'],
        },
      },
      {
        extends: true,
        test: {
          name: 'integracion',
          include: ['tests/integracion/**/*.test.ts'],
          // Antes de correr, comprueba la base y le aplica las migraciones.
          globalSetup: ['tests/integracion/preparar-base.ts'],
          // Las pruebas comparten la base de pruebas: los archivos corren de a uno.
          fileParallelism: false,
          env: entornoDePruebas,
        },
      },
    ],
  },
});

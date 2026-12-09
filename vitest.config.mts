import { defineConfig } from 'vitest/config';

import { entornoLocalDePruebas } from './tests/entorno-local.mts';

/**
 * Variables de las pruebas de integración: las de `.env.example`, con la base de pruebas en lugar
 * de la de desarrollo, y en un carril de trabajo en paralelo, la base de pruebas del carril
 * (tests/entorno-local.ts). Antes de correr, tests/integracion/preparar-base.ts comprueba que sea
 * una base de pruebas. Los archivos que guardan las pruebas van a una carpeta temporal, fuera del
 * proyecto.
 */
const entornoDePruebas = entornoLocalDePruebas();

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

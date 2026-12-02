import { execFileSync } from 'node:child_process';

import type { TestProject } from 'vitest/node';

import { exigirBaseDePruebas } from './utilidades/base-de-pruebas';

/** Une lo que la CLI de Prisma escribió antes de fallar. */
function salidaDe(error: unknown): string {
  if (typeof error !== 'object' || error === null) return '';
  const { stdout, stderr } = error as { stdout?: unknown; stderr?: unknown };
  return [stdout, stderr]
    .map((parte) => (parte ? String(parte) : ''))
    .join('\n')
    .trim();
}

/**
 * Preparación global de las pruebas de integración (docs/07-arquitectura-y-stack.md, «Pruebas»):
 * comprueba que las tres conexiones apunten a una base de pruebas y le aplica las migraciones
 * pendientes con el usuario de migraciones.
 */
export default function prepararBase(proyecto: TestProject): void {
  const { DATABASE_URL, DATABASE_URL_MIGRACIONES, DATABASE_URL_TRABAJOS } = proyecto.config.env;
  if (!DATABASE_URL || !DATABASE_URL_MIGRACIONES || !DATABASE_URL_TRABAJOS) {
    throw new Error(
      'Faltan DATABASE_URL_PRUEBAS, DATABASE_URL_MIGRACIONES_PRUEBAS o DATABASE_URL_TRABAJOS_PRUEBAS.',
    );
  }
  exigirBaseDePruebas(DATABASE_URL);
  exigirBaseDePruebas(DATABASE_URL_MIGRACIONES);
  exigirBaseDePruebas(DATABASE_URL_TRABAJOS);

  try {
    // La CLI de Prisma se ejecuta con el mismo Node, sin pasar por la consola del sistema.
    execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], {
      env: { ...process.env, DATABASE_URL_MIGRACIONES },
      stdio: 'pipe',
    });
  } catch (error) {
    throw new Error(
      'No se pudieron aplicar las migraciones a la base de pruebas. ' +
        '¿Está levantada la base local? Ejecuta pnpm db:levantar.\n\n' +
        salidaDe(error),
    );
  }
}

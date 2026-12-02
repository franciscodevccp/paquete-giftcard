import { PgBoss } from 'pg-boss';
import type { Logger } from 'pino';
import { z } from 'zod';

import { db } from '@/server/db';
import { ErrorDeEntorno } from '@/server/entorno';

import { ejecutarTarea } from './ejecutar';
import { ZONA_HORARIA_DE_LAS_TAREAS, type TareaProgramada } from './tarea';

/** Esquema de las colas. Lo crea una migración a nombre de giftcard_trabajos. */
export const ESQUEMA_DE_LAS_COLAS = 'pgboss';

/**
 * Valida `DATABASE_URL_TRABAJOS`, la conexión de pg-boss con el usuario giftcard_trabajos. Solo la
 * recibe el proceso de trabajos, así que no forma parte del entorno de la aplicación.
 */
export function conexionDeTrabajos(variables: Record<string, string | undefined>): string {
  const resultado = z
    .url({ protocol: /^postgres(ql)?$/ })
    .safeParse(variables.DATABASE_URL_TRABAJOS?.trim());
  if (!resultado.success) {
    throw new ErrorDeEntorno([
      variables.DATABASE_URL_TRABAJOS?.trim()
        ? 'DATABASE_URL_TRABAJOS: debe ser una URL postgresql://'
        : 'DATABASE_URL_TRABAJOS: es obligatoria',
    ]);
  }
  return resultado.data;
}

type OpcionesDelProceso = {
  /** `DATABASE_URL_TRABAJOS`. */
  conexion: string;
  tareas: readonly TareaProgramada[];
  registro: Logger;
  /**
   * Si es falso, las tareas quedan agendadas pero pg-boss no las envía solo a su hora. Las pruebas
   * lo usan para que ninguna tarea corra por sorpresa.
   */
  enviarAgendadas?: boolean;
};

/**
 * Proceso de trabajos (docs/07-arquitectura-y-stack.md, «Tareas en segundo plano»). Arranca pg-boss,
 * crea la cola de cada tarea, la agenda en hora de Chile y la atiende.
 *
 * pg-boss usa el usuario giftcard_trabajos, dueño de su esquema, que crea y mantiene sus propias
 * tablas. Las tareas leen y escriben los datos con el cliente de la aplicación (`db`).
 */
export async function iniciarProcesoDeTrabajos({
  conexion,
  tareas,
  registro,
  enviarAgendadas = true,
}: OpcionesDelProceso) {
  const boss = new PgBoss({
    connectionString: conexion,
    schema: ESQUEMA_DE_LAS_COLAS,
    // El esquema ya existe: pg-boss solo crea sus tablas dentro de él.
    createSchema: false,
    schedule: enviarAgendadas,
    application_name: 'giftcard-trabajos',
    max: 4,
  });
  // Sin este oyente, un error de pg-boss terminaría el proceso.
  boss.on('error', (error) => registro.error({ err: error }, 'Error en las colas de trabajo'));
  await boss.start();

  for (const tarea of tareas) {
    await boss.createQueue(tarea.nombre);
    await boss.schedule(tarea.nombre, tarea.horario, null, { tz: ZONA_HORARIA_DE_LAS_TAREAS });
    await boss.work(tarea.nombre, { includeMetadata: true }, async ([trabajo]) => {
      if (!trabajo) return;
      try {
        const resultado = await ejecutarTarea(tarea, trabajo.createdOn, db);
        registro.info({ tarea: tarea.nombre, trabajo: trabajo.id, resultado }, 'Tarea programada');
      } catch (error) {
        // pg-boss reintenta el trabajo según la configuración de su cola.
        registro.error({ err: error, tarea: tarea.nombre, trabajo: trabajo.id }, 'Tarea fallida');
        throw error;
      }
    });
  }
  registro.info({ tareas: tareas.map((tarea) => tarea.nombre) }, 'Proceso de trabajos iniciado');

  return {
    boss,
    /** Deja de tomar trabajos, espera los que están en curso y cierra las conexiones de pg-boss. */
    detener: () => boss.stop({ graceful: true, timeout: 30_000 }),
  };
}

import type { PrismaClient } from '@/generated/prisma/client';

import type { TareaProgramada } from './tarea';

export type ResultadoDeEjecucion = 'ejecutada' | 'ya-ejecutada';

/**
 * Ejecuta una tarea para la franja de `instante`, de forma que correrla dos veces no duplique sus
 * efectos (docs/07-arquitectura-y-stack.md, «Tareas en segundo plano»):
 *
 * - El registro en `ejecucion_tarea` y el trabajo de la tarea van en una sola transacción.
 * - El registro va primero. Si la franja ya tiene uno, esta ejecución no hace nada.
 * - Si la tarea falla, la transacción se deshace y no queda registro: se puede reintentar.
 * - Lo que va fuera de la transacción (`despues`, como enviar correos) corre al confirmarla, también
 *   si la franja ya tenía registro. Si falla, pg-boss reintenta el trabajo y `despues` vuelve a correr.
 */
export async function ejecutarTarea(
  tarea: TareaProgramada,
  instante: Date,
  db: Pick<PrismaClient, '$transaction'>,
): Promise<ResultadoDeEjecucion> {
  const franja = tarea.franja(instante);

  const resultado = await db.$transaction(
    async (tx) => {
      const { count } = await tx.ejecucionTarea.createMany({
        data: [{ tarea: tarea.nombre, franja }],
        skipDuplicates: true,
      });
      if (count === 0) return 'ya-ejecutada';

      const detalle = await tarea.ejecutar({ tx, franja });
      if (detalle) {
        await tx.ejecucionTarea.update({
          where: { tarea_franja: { tarea: tarea.nombre, franja } },
          data: { detalle },
        });
      }
      return 'ejecutada';
    },
    tarea.tiempoMaximo === undefined ? undefined : { timeout: tarea.tiempoMaximo },
  );
  if (tarea.despues) await tarea.despues();
  return resultado;
}

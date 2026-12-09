import { db } from '@/server/db';

/**
 * Minutos medidos por el monitor externo (K.14; supuestos de T10.3 en docs/05-reglas-de-negocio.md,
 * sección 9). De aquí salen la disponibilidad del mes en curso y el informe mensual.
 */

/** El minuto de un instante, sin segundos. */
export function minutoDe(instante: Date): Date {
  return new Date(Math.floor(instante.getTime() / 60_000) * 60_000);
}

/**
 * Guarda el minuto en que la plataforma respondió al monitor con la base disponible. Lo llama
 * `/api/salud` cuando la consulta trae el token del monitor, y la escritura es su comprobación de la
 * base. Dos consultas en el mismo minuto guardan una sola fila.
 */
export async function registrarChequeoDelMonitor(instante = new Date()): Promise<void> {
  await db.chequeoMonitor.createMany({
    data: [{ minuto: minutoDe(instante) }],
    skipDuplicates: true,
  });
}

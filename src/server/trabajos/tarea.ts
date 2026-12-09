import type { Prisma } from '@/generated/prisma/client';

/**
 * Tareas programadas (docs/07-arquitectura-y-stack.md, «Tareas en segundo plano»). Los horarios se
 * escriben en hora de Chile continental: pg-boss los agenda en esta zona, con su cambio de hora.
 */
export const ZONA_HORARIA_DE_LAS_TAREAS = 'America/Santiago';

export type ContextoDeTarea = {
  /** Transacción donde la tarea hace todo su trabajo, junto con su registro. */
  tx: Prisma.TransactionClient;
  /** Franja que cubre esta ejecución. */
  franja: Date;
};

export type TareaProgramada = {
  /** Nombre de la tarea y de su cola, por ejemplo `alertas.evaluar`. */
  nombre: string;
  /** Horario cron (minuto, hora, día, mes, día de la semana) en hora de Chile. */
  horario: string;
  descripcion: string;
  /**
   * Franja que cubre una ejecución que partió en `instante`. Dos ejecuciones de la misma franja
   * son la misma: la segunda no hace nada.
   */
  franja: (instante: Date) => Date;
  /**
   * Tiempo máximo de la transacción de la tarea, en milisegundos, para una tarea que recorre muchos
   * datos. Sin él, rige el de Prisma: 5 segundos.
   */
  tiempoMaximo?: number;
  /** Trabajo de la tarea. Devuelve un detalle breve para el registro, sin datos personales. */
  ejecutar: (contexto: ContextoDeTarea) => Promise<Prisma.InputJsonObject | null>;
  /**
   * Lo que sigue a la transacción ya confirmada, fuera de ella, como enviar los correos que la tarea
   * dejó en la bandeja de salida (T7.3). Corre también si la franja ya se había ejecutado, así un
   * reintento completa lo que quedó pendiente: debe poder repetirse sin duplicar efectos.
   */
  despues?: () => Promise<void>;
};

/**
 * Inicio del tramo de `minutos` que contiene `instante`. Sirve para tramos que dividen la hora. Una
 * tarea diaria usa `inicioDelDiaDe` (src/lib/fechas.ts), que sigue el día de Chile.
 */
export function inicioDeFranja(instante: Date, minutos: number): Date {
  const largo = minutos * 60_000;
  return new Date(Math.floor(instante.getTime() / largo) * largo);
}

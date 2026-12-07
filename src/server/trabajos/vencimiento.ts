import { inicioDelDiaDe } from '@/lib/fechas';
import { vencerTarjetas } from '@/server/servicios/estados-de-tarjeta';

import type { TareaProgramada } from './tarea';

/**
 * Vencimiento diario de las tarjetas (RN-07; docs/07-arquitectura-y-stack.md, «Tareas en segundo
 * plano»): a las 00:10 de Chile pasa a Vencida las tarjetas Disponibles, Asignadas o Bloqueadas cuyo
 * vencimiento es anterior a hoy. Cada tarjeta deja su movimiento y su evento de la plataforma en la
 * bitácora, en la misma transacción que la ejecución de la tarea.
 */
export const vencimientoDeTarjetas: TareaProgramada = {
  nombre: 'tarjetas.vencer',
  horario: '10 0 * * *',
  descripcion: 'Pasa a Vencida las tarjetas cuyo vencimiento es anterior a hoy (RN-07).',
  franja: inicioDelDiaDe,
  // Un día puede vencer muchas tarjetas: cada una deja su movimiento y su evento.
  tiempoMaximo: 5 * 60_000,
  async ejecutar({ tx }) {
    return vencerTarjetas(tx, new Date());
  },
};

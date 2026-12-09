import { evaluarAlertas } from '@/server/alertas/motor';

import { inicioDeFranja, type TareaProgramada } from './tarea';

/**
 * Evaluación de las alertas cada hora (F.6, F.7, I.1 a I.4; docs/05-reglas-de-negocio.md, sección 6):
 * genera, recuerda y resuelve las alertas sin que nadie entre a la plataforma. Todo va en la
 * transacción de la ejecución, con su registro en `ejecucion_tarea` y los totales de la evaluación.
 */
export const evaluacionDeAlertas: TareaProgramada = {
  nombre: 'alertas.evaluar',
  horario: '0 * * * *',
  descripcion: 'Genera, recuerda y resuelve las alertas (F.6, F.7, I.1 a I.4).',
  franja: (instante) => inicioDeFranja(instante, 60),
  // Recorre las tarjetas entregadas y por vencer, y puede crear muchas notificaciones.
  tiempoMaximo: 5 * 60_000,
  async ejecutar({ tx }) {
    return evaluarAlertas(tx, new Date());
  },
};

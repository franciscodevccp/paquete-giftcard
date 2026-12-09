import { evaluarAlertas } from '@/server/alertas/motor';
import { enviarCorreosPendientes } from '@/server/correo/bandeja';

import { inicioDeFranja, type TareaProgramada } from './tarea';

/**
 * Evaluación de las alertas cada hora (F.6, F.7, I.1 a I.4; docs/05-reglas-de-negocio.md, sección 6):
 * genera, recuerda y resuelve las alertas sin que nadie entre a la plataforma. Todo va en la
 * transacción de la ejecución, con su registro en `ejecucion_tarea` y los totales de la evaluación.
 * Apenas se confirma, envía los correos que la evaluación dejó en la bandeja de salida (O.14): una
 * alerta nueva llega por correo en menos de un minuto.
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
  async despues() {
    await enviarCorreosPendientes();
  },
};

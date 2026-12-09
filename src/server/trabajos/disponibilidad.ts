import { inicioDelMesDe } from '@/server/disponibilidad';
import { generarInformeDelMesAnterior } from '@/server/servicios/informes-de-disponibilidad';

import type { TareaProgramada } from './tarea';

/**
 * Genera el día 1 de cada mes el informe de disponibilidad del mes anterior (K.15; T10.3), si no
 * existe: si soporte ya lo generó, o si la tarea corre dos veces, no hace nada. Su evento queda en
 * la bitácora a nombre de la plataforma.
 */
export const informeDeDisponibilidad: TareaProgramada = {
  nombre: 'disponibilidad.informe',
  horario: '30 0 1 * *',
  descripcion: 'Genera el informe de disponibilidad del mes anterior.',
  franja: inicioDelMesDe,
  // Lee los minutos del monitor del mes: unos 44.640.
  tiempoMaximo: 60_000,
  async ejecutar({ tx, franja }) {
    return generarInformeDelMesAnterior(tx, franja);
  },
};

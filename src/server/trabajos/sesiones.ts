import { cerrarSesionesVencidas } from '@/server/servicios/sesiones';

import { inicioDeFranja, type TareaProgramada } from './tarea';

/**
 * Cierra y registra las sesiones vencidas por inactividad o por su vida máxima que nadie volvió a
 * usar (B.3). Las que se usan las cierra la validación de cada petición.
 */
export const cierreDeSesionesVencidas: TareaProgramada = {
  nombre: 'sesiones.cerrar_vencidas',
  horario: '*/15 * * * *',
  descripcion: 'Cierra y registra las sesiones vencidas.',
  franja: (instante) => inicioDeFranja(instante, 15),
  ejecutar: async ({ tx }) => ({ cerradas: await cerrarSesionesVencidas(tx, new Date()) }),
};

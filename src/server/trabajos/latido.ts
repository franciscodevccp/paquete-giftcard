import { inicioDeFranja, type TareaProgramada } from './tarea';

/**
 * Tarea de ejemplo de T0.6: cada 15 minutos deja constancia de que el proceso de trabajos está
 * vivo. Su registro en `ejecucion_tarea` muestra que las tareas corren solas y a su hora.
 */
export const latido: TareaProgramada = {
  nombre: 'sistema.latido',
  horario: '*/15 * * * *',
  descripcion: 'Registra que el proceso de trabajos está vivo.',
  franja: (instante) => inicioDeFranja(instante, 15),
  ejecutar: () => Promise.resolve({ proceso: 'trabajos' }),
};

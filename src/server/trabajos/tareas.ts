import { evaluacionDeAlertas } from './alertas';
import { envioDeCorreos, resumenDiarioDeAlertas } from './correos';
import { informeDeDisponibilidad } from './disponibilidad';
import { reintentoDeDocumentos } from './documentos';
import { latido } from './latido';
import { cierreDeSesionesVencidas } from './sesiones';
import type { TareaProgramada } from './tarea';
import { vencimientoDeTarjetas } from './vencimiento';
import { verificacionDeLaCadena } from './verificar-cadena';

/**
 * Registro de las tareas programadas que corre el proceso de trabajos. Cada tarea nueva se agrega
 * aquí y en la tabla de docs/07-arquitectura-y-stack.md («Tareas en segundo plano»).
 */
export const TAREAS: readonly TareaProgramada[] = [
  latido,
  cierreDeSesionesVencidas,
  verificacionDeLaCadena,
  vencimientoDeTarjetas,
  evaluacionDeAlertas,
  envioDeCorreos,
  resumenDiarioDeAlertas,
  reintentoDeDocumentos,
  informeDeDisponibilidad,
];

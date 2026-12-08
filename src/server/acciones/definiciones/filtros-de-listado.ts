import { z } from 'zod';

import { leerParametrosDeListado, type ConfiguracionDeListado } from '@/lib/listados';

/**
 * Esquema de los filtros de una exportación: llegan como los parámetros de la URL de la pantalla, y
 * se leen igual que en ella. Un valor desconocido se descarta y nunca llega a la consulta.
 */
export function filtrosDeListado<O extends string, F extends string>(
  configuracion: ConfiguracionDeListado<O, F>,
) {
  return z
    .record(z.string(), z.string())
    .transform((parametros) => leerParametrosDeListado(parametros, configuracion));
}

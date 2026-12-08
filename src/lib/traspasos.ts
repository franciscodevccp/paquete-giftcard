import { z } from 'zod';

import type { TonoDeEstado } from './estados';

/**
 * Traspaso de custodia (D.6; RN-26 y supuestos de T3.1 en docs/05-reglas-de-negocio.md). Lo
 * comparten el formulario y la acción: el mismo esquema valida en el navegador y en el servidor.
 */

/** Tarjetas por traspaso: así se registra en una sola transacción breve (supuesto de T3.1). */
export const MAXIMO_DE_TARJETAS_POR_TRASPASO = 500;

export const LARGO_MAXIMO_DE_LA_OBSERVACION = 500;

/** Estados de un traspaso. No son configurables: no están en la pantalla de estados (L.4). */
export const ESTADOS_DE_TRASPASO = {
  EMITIDO: { etiqueta: 'Emitido', tono: 'informacion' },
  RECIBIDO: { etiqueta: 'Recibido', tono: 'exito' },
  ANULADO: { etiqueta: 'Anulado', tono: 'neutro' },
} as const satisfies Record<string, { etiqueta: string; tono: TonoDeEstado }>;

export const esquemaDeTraspaso = z
  .object({
    tarjetaIds: z
      .array(z.uuid('Elija las tarjetas de la lista.'))
      .min(1, 'Elija al menos una tarjeta.')
      .max(
        MAXIMO_DE_TARJETAS_POR_TRASPASO,
        `Un traspaso lleva hasta ${MAXIMO_DE_TARJETAS_POR_TRASPASO} tarjetas. Divídalas en varios traspasos.`,
      )
      .refine((ids) => new Set(ids).size === ids.length, 'Hay una tarjeta repetida.'),
    unidadDestinoId: z.uuid('Elija la unidad de destino.'),
    entregadoPorId: z.uuid('Elija quién entrega las tarjetas.'),
    recibidoPorId: z.uuid('Elija quién recibe las tarjetas.'),
    observacion: z
      .string()
      .trim()
      .max(
        LARGO_MAXIMO_DE_LA_OBSERVACION,
        `La observación puede tener hasta ${LARGO_MAXIMO_DE_LA_OBSERVACION} caracteres.`,
      ),
  })
  .refine((traspaso) => traspaso.entregadoPorId !== traspaso.recibidoPorId, {
    path: ['recibidoPorId'],
    message: 'Quien recibe debe ser una persona distinta de quien entrega.',
  });

export type TraspasoNuevo = z.output<typeof esquemaDeTraspaso>;

/**
 * La persona pertenece a la unidad o a una superior: su unidad principal es la misma o la contiene
 * en el árbol (supuesto de T3.1). Las rutas materializadas terminan en `/`, así que comparar por
 * prefijo no confunde `/nac/r08/` con `/nac/r081/`.
 */
export function perteneceALaUnidadOSuperior(rutaDeLaPersona: string, rutaDeLaUnidad: string) {
  return rutaDeLaUnidad.startsWith(rutaDeLaPersona);
}

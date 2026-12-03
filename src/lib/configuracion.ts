import { z } from 'zod';

import { TONOS_DE_ESTADO } from './estados';

/**
 * Catálogos, estados, transiciones y parámetros (L.1, L.4, J.12; docs/04-modelo-de-datos.md,
 * sección 10). Esquemas que comparten los formularios y las acciones. Los largos y formatos son
 * supuestos de T1.7.
 */

const id = z.uuid();
const version = z.number().int().min(0);

/** Código de un valor de catálogo: de 2 a 40 letras, números, guiones o guiones bajos. */
export const codigoDeValor = z
  .string()
  .trim()
  .toUpperCase()
  .min(1, 'Ingrese el código.')
  .regex(
    /^[A-Z0-9][A-Z0-9_-]{1,39}$/,
    'Use de 2 a 40 letras, números, guiones o guiones bajos, sin espacios.',
  );

const nombreDeValor = z
  .string()
  .trim()
  .min(2, 'Ingrese un nombre de al menos 2 caracteres.')
  .max(100, 'El nombre puede tener hasta 100 caracteres.');

/** Posición del valor en las listas que lo ofrecen. Llega como texto desde el formulario. */
const orden = z.coerce
  .number('Ingrese el orden, un número de 1 a 999.')
  .int('Ingrese el orden sin decimales.')
  .min(1, 'El orden va de 1 a 999.')
  .max(999, 'El orden va de 1 a 999.');

export const esquemaDeValorNuevo = z.object({
  catalogoId: id,
  codigo: codigoDeValor,
  nombre: nombreDeValor,
  orden,
  /** Solo en los subestados: el estado de la tarjeta. Lo revisa el servicio. */
  estado: z.string().trim().optional(),
});
export type ValorNuevo = z.output<typeof esquemaDeValorNuevo>;

export const esquemaDeEdicionDeValor = z.object({ id, version, nombre: nombreDeValor, orden });
export type EdicionDeValor = z.output<typeof esquemaDeEdicionDeValor>;

export const esquemaDeEstadoDeValor = z.object({ id, version, activo: z.boolean() });
export type EstadoDeValor = z.output<typeof esquemaDeEstadoDeValor>;

export const esquemaDeEdicionDeEstado = z.object({
  id,
  version,
  etiqueta: z
    .string()
    .trim()
    .min(2, 'Ingrese una etiqueta de al menos 2 caracteres.')
    .max(40, 'La etiqueta puede tener hasta 40 caracteres.'),
  color: z.enum(TONOS_DE_ESTADO, 'Elija el color.'),
  descripcion: z.string().trim().max(300, 'La descripción puede tener hasta 300 caracteres.'),
});
export type EdicionDeEstado = z.output<typeof esquemaDeEdicionDeEstado>;

/** Las transiciones de la tarjeta se guardan juntas, cada una con su versión. */
export const esquemaDeTransiciones = z.object({
  transiciones: z
    .array(z.object({ id, version, activa: z.boolean(), requiereMotivo: z.boolean() }))
    .min(1, 'No hay transiciones para guardar.')
    .max(100),
});
export type EdicionDeTransiciones = z.output<typeof esquemaDeTransiciones>;

/** El valor llega como texto; el servidor lo lee según el tipo del parámetro. */
export const esquemaDeEdicionDeParametro = z.object({
  id,
  version,
  valor: z.string().trim().min(1, 'Ingrese el valor.').max(20, 'El valor es demasiado largo.'),
});
export type EdicionDeParametro = z.output<typeof esquemaDeEdicionDeParametro>;

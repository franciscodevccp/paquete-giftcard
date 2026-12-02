import { z } from 'zod';

import { CODIGOS_DE_REGION } from './regiones';

/**
 * Unidades organizacionales y centros de responsabilidad (J.9, D.1; docs/03-roles-y-permisos.md,
 * «Unidades organizacionales»). Lo comparten los formularios y el servidor.
 */

export const TIPOS_DE_UNIDAD = [
  'NACIONAL',
  'DIRECCION_REGIONAL',
  'RESIDENCIA_FAMILIAR',
  'PROGRAMA_FAE',
  'OTRA',
] as const;

export type TipoDeUnidad = (typeof TIPOS_DE_UNIDAD)[number];

/** La Dirección Nacional la crea la semilla: el administrador crea las demás. */
export const TIPOS_DE_UNIDAD_CREABLES = [
  'DIRECCION_REGIONAL',
  'RESIDENCIA_FAMILIAR',
  'PROGRAMA_FAE',
  'OTRA',
] as const satisfies readonly TipoDeUnidad[];

export const NOMBRES_DE_TIPO: Record<TipoDeUnidad, string> = {
  NACIONAL: 'Dirección Nacional',
  DIRECCION_REGIONAL: 'Dirección Regional',
  RESIDENCIA_FAMILIAR: 'Residencia Familiar',
  PROGRAMA_FAE: 'Programa de Familias de Acogida',
  OTRA: 'Otra unidad',
};

/** Tipos de unidad superior que admite cada tipo. */
export const SUPERIORES_PERMITIDOS: Record<TipoDeUnidad, readonly TipoDeUnidad[]> = {
  NACIONAL: [],
  DIRECCION_REGIONAL: ['NACIONAL'],
  RESIDENCIA_FAMILIAR: ['DIRECCION_REGIONAL'],
  PROGRAMA_FAE: ['DIRECCION_REGIONAL'],
  OTRA: ['NACIONAL', 'DIRECCION_REGIONAL'],
};

/** Código corto y único de una unidad o un centro: hasta 20 letras, números o guiones. */
export const codigo = z
  .string()
  .trim()
  .toUpperCase()
  .min(1, 'Ingrese el código.')
  .regex(/^[A-Z0-9][A-Z0-9-]{0,19}$/, 'Use hasta 20 letras, números o guiones, sin espacios.');

const nombre = z
  .string()
  .trim()
  .min(3, 'Ingrese un nombre de al menos 3 caracteres.')
  .max(150, 'El nombre puede tener hasta 150 caracteres.');

const version = z.number().int().min(0);

export const esquemaDeUnidadNueva = z
  .object({
    tipo: z.enum(TIPOS_DE_UNIDAD_CREABLES, 'Elija el tipo de unidad.'),
    codigo,
    nombre,
    padreId: z.uuid('Elija la unidad superior.'),
    regionCodigo: z.enum(CODIGOS_DE_REGION, 'Elija la región.').optional(),
  })
  .refine((datos) => datos.tipo !== 'DIRECCION_REGIONAL' || datos.regionCodigo, {
    path: ['regionCodigo'],
    message: 'Elija la región de la dirección regional.',
  });

export type UnidadNueva = z.output<typeof esquemaDeUnidadNueva>;

export const esquemaDeEdicionDeUnidad = z.object({
  id: z.uuid(),
  version,
  codigo,
  nombre,
});

export type EdicionDeUnidad = z.output<typeof esquemaDeEdicionDeUnidad>;

export const esquemaDeEstado = z.object({
  id: z.uuid(),
  version,
  activa: z.boolean(),
});

export type CambioDeEstado = z.output<typeof esquemaDeEstado>;

export const esquemaDeCentroNuevo = z.object({
  codigo,
  nombre,
  unidadId: z.uuid('Elija la unidad.'),
});

export type CentroNuevo = z.output<typeof esquemaDeCentroNuevo>;

export const esquemaDeEdicionDeCentro = z.object({
  id: z.uuid(),
  version,
  codigo,
  nombre,
});

export type EdicionDeCentro = z.output<typeof esquemaDeEdicionDeCentro>;

/** Ruta de una unidad que depende de la unidad con `rutaSuperior`. */
export function rutaHija(rutaSuperior: string, codigoDeUnidad: string): string {
  return `${rutaSuperior}${codigoDeUnidad.toLowerCase()}/`;
}

/** Nivel de la unidad en el árbol: 0 la Dirección Nacional, 1 las regionales, 2 las demás. */
export function nivelEnElArbol(ruta: string): number {
  return ruta.split('/').filter(Boolean).length - 1;
}

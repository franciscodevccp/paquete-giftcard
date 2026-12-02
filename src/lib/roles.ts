import { z } from 'zod';

/**
 * Roles y su asignación (B.1, B.2, L.2; docs/03-roles-y-permisos.md). Lo comparten los formularios y
 * el servidor. Las claves de la matriz las revisa el servicio contra el catálogo de permisos.
 */

export const LARGO_MAXIMO_DE_NOMBRE_DE_ROL = 60;
export const LARGO_MAXIMO_DE_DESCRIPCION_DE_ROL = 300;

const nombre = z
  .string()
  .trim()
  .min(3, 'Ingrese un nombre de al menos 3 caracteres.')
  .max(
    LARGO_MAXIMO_DE_NOMBRE_DE_ROL,
    `El nombre puede tener hasta ${LARGO_MAXIMO_DE_NOMBRE_DE_ROL} caracteres.`,
  );

const descripcion = z
  .string()
  .trim()
  .max(
    LARGO_MAXIMO_DE_DESCRIPCION_DE_ROL,
    `La descripción puede tener hasta ${LARGO_MAXIMO_DE_DESCRIPCION_DE_ROL} caracteres.`,
  );

/** Claves marcadas en la matriz de permisos. */
const permisos = z.array(z.string().max(60)).max(200);

const version = z.number().int().min(0);

export const esquemaDeRolNuevo = z.object({ nombre, descripcion, permisos });

export type RolNuevo = z.output<typeof esquemaDeRolNuevo>;

export const esquemaDeEdicionDeRol = z.object({
  id: z.uuid(),
  version,
  nombre,
  descripcion,
  permisos,
});

export type EdicionDeRol = z.output<typeof esquemaDeEdicionDeRol>;

export const esquemaDeEstadoDeRol = z.object({
  id: z.uuid(),
  version,
  activo: z.boolean(),
});

export type CambioDeEstadoDeRol = z.output<typeof esquemaDeEstadoDeRol>;

export const esquemaDeAsignacionDeRol = z.object({
  rolId: z.uuid('Elija el rol.'),
  correo: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, 'Ingrese el correo del usuario.')
    .pipe(z.email('Ingrese un correo válido.')),
  unidadId: z.uuid('Elija la unidad de alcance.'),
});

export type AsignacionDeRol = z.output<typeof esquemaDeAsignacionDeRol>;

export const esquemaDeRetiroDeRol = z.object({ id: z.uuid() });

export type RetiroDeRol = z.output<typeof esquemaDeRetiroDeRol>;

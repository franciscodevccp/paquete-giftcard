import type { Prisma } from '@/generated/prisma/client';
import { nivelEnElArbol } from '@/lib/unidades';
import { ErrorNoEncontrado, ErrorSinPermiso } from '@/server/errores';

import type { ClaveDePermiso } from './catalogo';
import type { ContextoDeUsuario } from './contexto';

/**
 * Comprobación de permiso y alcance (docs/03-roles-y-permisos.md, «Cómo se implementa»). Se usa en
 * el servidor, en cada acción y en cada consulta: ocultar un botón no protege nada.
 */

export function tienePermiso(usuario: ContextoDeUsuario, permiso: ClaveDePermiso): boolean {
  return usuario.permisos.has(permiso);
}

export function exigirPermiso(usuario: ContextoDeUsuario, permiso: ClaveDePermiso): void {
  if (!tienePermiso(usuario, permiso)) throw new ErrorSinPermiso(permiso);
}

/** Rutas de las unidades donde el usuario ejerce el permiso. */
export function alcanceDe(usuario: ContextoDeUsuario, permiso: ClaveDePermiso): readonly string[] {
  return usuario.alcances.get(permiso) ?? [];
}

/** Una unidad, por su ruta, está dentro del alcance del permiso si depende de alguna de sus raíces. */
export function estaEnAlcance(
  usuario: ContextoDeUsuario,
  permiso: ClaveDePermiso,
  ruta: string,
): boolean {
  return alcanceDe(usuario, permiso).some((raiz) => ruta.startsWith(raiz));
}

/**
 * El usuario ejerce el permiso en toda la institución: su alcance incluye la Dirección Nacional, la
 * única unidad en la raíz del árbol.
 */
export function tieneAlcanceNacional(usuario: ContextoDeUsuario, permiso: ClaveDePermiso): boolean {
  return alcanceDe(usuario, permiso).some((raiz) => nivelEnElArbol(raiz) === 0);
}

/**
 * Exige el permiso con alcance nacional, para lo que vale en toda la institución, como los roles
 * (docs/03-roles-y-permisos.md, «Reglas de alcance»). Sin ese alcance responde «sin permiso».
 */
export function exigirPermisoNacional(usuario: ContextoDeUsuario, permiso: ClaveDePermiso): void {
  if (!tieneAlcanceNacional(usuario, permiso)) throw new ErrorSinPermiso(permiso);
}

/**
 * Exige que la unidad esté dentro del alcance. Si no lo está, responde «no encontrado»: la respuesta
 * no revela si el registro existe (docs/08-seguridad.md, sección 3).
 */
export function exigirAlcance(
  usuario: ContextoDeUsuario,
  permiso: ClaveDePermiso,
  ruta: string,
): void {
  if (!estaEnAlcance(usuario, permiso, ruta)) {
    throw new ErrorNoEncontrado(`Fuera del alcance de ${permiso}`);
  }
}

/**
 * Filtro de Prisma con las unidades dentro del alcance, para aplicarlo en la consulta y nunca
 * después en memoria. Sin alcance no deja pasar ninguna.
 */
export function unidadesEnAlcance(
  usuario: ContextoDeUsuario,
  permiso: ClaveDePermiso,
): Prisma.UnidadOrganizacionalWhereInput {
  const raices = alcanceDe(usuario, permiso);
  if (raices.length === 0) return { id: { in: [] } };
  return { OR: raices.map((raiz) => ({ ruta: { startsWith: raiz } })) };
}

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';

import { RUTA_DE_CAMBIO_OBLIGATORIO, RUTA_DE_INGRESO } from '@/lib/acceso';

import { validarSesion, type SesionValida } from './acceso';
import type { ClaveDePermiso } from './permisos/catalogo';
import type { ContextoDeUsuario } from './permisos/contexto';
import { tienePermiso } from './permisos/verificar';

/**
 * Sesión de la petición en curso (docs/07-arquitectura-y-stack.md, «Estructura de carpetas»). Se
 * valida una sola vez por petición aunque la pidan varias partes de la página. La tarea T1.4 suma
 * los roles, los permisos y el alcance del usuario.
 */
export const obtenerSesion = cache(async (): Promise<SesionValida | null> =>
  validarSesion(await headers(), new Date()),
);

/**
 * Sesión de la petición, o redirección a `/ingresar` si no hay una válida. Quien debe cambiar su
 * contraseña va a `/cambiar-clave`, salvo en esa misma pantalla.
 */
export async function exigirSesion({
  aunqueDebaCambiarClave = false,
}: { aunqueDebaCambiarClave?: boolean } = {}): Promise<SesionValida> {
  const sesion = await obtenerSesion();
  if (!sesion) redirect(RUTA_DE_INGRESO);
  if (sesion.debeCambiarClave && !aunqueDebaCambiarClave) redirect(RUTA_DE_CAMBIO_OBLIGATORIO);
  return sesion;
}

/**
 * Usuario de la sesión con sus permisos y su alcance (docs/03-roles-y-permisos.md, «Cómo se
 * implementa»). Hasta que T1.4 asigne roles, nadie tiene permisos: toda acción y toda pantalla que
 * exige uno responde «sin permiso».
 */
export const obtenerContextoDeUsuario = cache(async (): Promise<ContextoDeUsuario | null> => {
  const sesion = await obtenerSesion();
  if (!sesion) return null;
  return {
    id: sesion.usuario.id,
    nombre: sesion.usuario.nombre,
    rol: null,
    permisos: new Set(),
    alcances: new Map(),
  };
});

/**
 * Contexto del usuario de una pantalla que exige `permiso`. Sin sesión lleva a `/ingresar`; sin el
 * permiso, a «No tiene permiso para esta acción».
 */
export async function exigirPermisoEnPagina(permiso: ClaveDePermiso): Promise<ContextoDeUsuario> {
  return exigirAlgunPermisoEnPagina([permiso]);
}

/** Como `exigirPermisoEnPagina`, para una pantalla a la que basta uno de varios permisos. */
export async function exigirAlgunPermisoEnPagina(
  permisos: readonly ClaveDePermiso[],
): Promise<ContextoDeUsuario> {
  await exigirSesion();
  const usuario = await obtenerContextoDeUsuario();
  if (!usuario) redirect(RUTA_DE_INGRESO);
  if (!permisos.some((permiso) => tienePermiso(usuario, permiso))) redirect('/sin-permiso');
  return usuario;
}

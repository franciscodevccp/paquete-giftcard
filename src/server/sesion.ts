import { headers } from 'next/headers';
import { forbidden, redirect } from 'next/navigation';
import { cache } from 'react';

import { RUTA_DE_CAMBIO_OBLIGATORIO, RUTA_DE_INGRESO } from '@/lib/acceso';

import { validarSesion, type SesionValida } from './acceso';
import { db } from './db';
import type { ClaveDePermiso } from './permisos/catalogo';
import { cargarContexto, type ContextoDeUsuario } from './permisos/contexto';
import { tieneAlcanceNacional, tienePermiso } from './permisos/verificar';

/**
 * Sesión de la petición en curso (docs/07-arquitectura-y-stack.md, «Estructura de carpetas»). Se
 * valida una sola vez por petición aunque la pidan varias partes de la página.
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
 * implementa»), armados con sus roles vigentes una vez por petición. Un cambio en sus roles o en la
 * matriz de un rol rige desde la petición siguiente.
 */
export const obtenerContextoDeUsuario = cache(async (): Promise<ContextoDeUsuario | null> => {
  const sesion = await obtenerSesion();
  if (!sesion) return null;
  return cargarContexto(db, { id: sesion.usuario.id, nombre: sesion.usuario.nombre }, new Date());
});

/**
 * Contexto del usuario de una pantalla que exige `permiso`. Sin sesión lleva a `/ingresar`; sin el
 * permiso responde 403 con «No tiene permiso para esta acción» (B.2).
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
  if (!permisos.some((permiso) => tienePermiso(usuario, permiso))) forbidden();
  return usuario;
}

/**
 * Como `exigirPermisoEnPagina`, para lo que vale en toda la institución, como los roles: exige el
 * permiso con alcance nacional.
 */
export async function exigirPermisoNacionalEnPagina(
  permiso: ClaveDePermiso,
): Promise<ContextoDeUsuario> {
  const usuario = await exigirPermisoEnPagina(permiso);
  if (!tieneAlcanceNacional(usuario, permiso)) forbidden();
  return usuario;
}

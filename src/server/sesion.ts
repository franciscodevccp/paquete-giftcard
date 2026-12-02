import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';

import { RUTA_DE_CAMBIO_OBLIGATORIO, RUTA_DE_INGRESO } from '@/lib/acceso';

import { validarSesion, type SesionValida } from './acceso';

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

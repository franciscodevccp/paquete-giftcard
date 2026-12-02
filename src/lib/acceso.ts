import { z } from 'zod';

import { LARGO_MAXIMO_DE_CLAVE } from './validaciones';

/** Acceso a la plataforma (B.5). Lo comparten el formulario de `/ingresar` y su acción. */

export const RUTA_DE_INGRESO = '/ingresar';
export const RUTA_DE_INICIO = '/inicio';

export const esquemaDeIngreso = z.object({
  correo: z
    .string()
    .trim()
    .min(1, 'Ingrese su correo.')
    .max(254, 'Ingrese un correo válido.')
    .pipe(z.email('Ingrese un correo válido.')),
  clave: z
    .string()
    .min(1, 'Ingrese su contraseña.')
    .max(LARGO_MAXIMO_DE_CLAVE, 'Ingrese su contraseña.'),
  /** Pantalla a la que se vuelve después de ingresar. */
  volver: z.string().max(2000).optional(),
});

export type DatosDeIngreso = z.input<typeof esquemaDeIngreso>;

/** Aviso fijo de la regla de bloqueo. Se muestra igual exista o no la cuenta. */
export function avisoDeBloqueo(intentos: number, minutos: number): string {
  return `Después de ${intentos} intentos fallidos seguidos, la cuenta se bloquea por ${minutos} minutos.`;
}

/**
 * Ruta interna a la que se vuelve después de ingresar. Solo se aceptan rutas de la propia
 * plataforma: un enlace manipulado nunca lleva a otro sitio.
 */
export function rutaDeRetornoSegura(volver: string | null | undefined): string {
  if (!volver?.startsWith('/') || volver.startsWith('//') || volver.includes('\\')) {
    return RUTA_DE_INICIO;
  }
  const base = 'http://plataforma.invalid';
  let url: URL;
  try {
    url = new URL(volver, base);
  } catch {
    return RUTA_DE_INICIO;
  }
  if (url.origin !== base) return RUTA_DE_INICIO;
  if (url.pathname === RUTA_DE_INGRESO || url.pathname.startsWith('/api/')) return RUTA_DE_INICIO;
  return `${url.pathname}${url.search}`;
}

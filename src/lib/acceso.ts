import { z } from 'zod';

import { LARGO_MAXIMO_DE_CLAVE } from './validaciones';

/**
 * Acceso a la plataforma (B.5, B.7). Lo comparten los formularios de ingreso, recuperación y cambio
 * de contraseña y sus acciones.
 */

export const RUTA_DE_INGRESO = '/ingresar';
export const RUTA_DE_INICIO = '/inicio';
export const RUTA_DE_RECUPERACION = '/recuperar-acceso';
export const RUTA_DE_RESTABLECIMIENTO = '/restablecer-clave';
export const RUTA_DE_CAMBIO_OBLIGATORIO = '/cambiar-clave';

/** Vigencia del enlace de recuperación de acceso (docs/08-seguridad.md, sección 1). */
export const VIGENCIA_DEL_ENLACE_MINUTOS = 30;

/** Respuesta de la recuperación: la misma exista o no la cuenta. */
export const MENSAJE_DE_RECUPERACION = `Si el correo corresponde a una cuenta, le enviamos un enlace para crear una nueva contraseña. El enlace vence en ${VIGENCIA_DEL_ENLACE_MINUTOS} minutos y sirve una sola vez.`;

const correoIngresado = z
  .string()
  .trim()
  .min(1, 'Ingrese su correo.')
  .max(254, 'Ingrese un correo válido.')
  .pipe(z.email('Ingrese un correo válido.'));

export const esquemaDeIngreso = z.object({
  correo: correoIngresado,
  clave: z
    .string()
    .min(1, 'Ingrese su contraseña.')
    .max(LARGO_MAXIMO_DE_CLAVE, 'Ingrese su contraseña.'),
  /** Pantalla a la que se vuelve después de ingresar. */
  volver: z.string().max(2000).optional(),
});

export type DatosDeIngreso = z.input<typeof esquemaDeIngreso>;

export const esquemaDeRecuperacion = z.object({ correo: correoIngresado });

export type DatosDeRecuperacion = z.input<typeof esquemaDeRecuperacion>;

/**
 * Contraseña nueva y su confirmación. `largoMinimo` es el parámetro `seguridad.clave_largo_minimo`:
 * el formulario lo recibe de su página. El servidor revisa además la política completa
 * (`revisarClaveNueva`), con el correo y el nombre del usuario.
 */
function camposDeClaveNueva(largoMinimo: number) {
  return {
    clave: z
      .string()
      .min(largoMinimo, `La contraseña debe tener al menos ${largoMinimo} caracteres.`)
      .max(
        LARGO_MAXIMO_DE_CLAVE,
        `La contraseña puede tener hasta ${LARGO_MAXIMO_DE_CLAVE} caracteres.`,
      ),
    confirmacion: z.string().min(1, 'Repita la contraseña nueva.'),
  };
}

const confirmacionCoincide = {
  check: (datos: { clave: string; confirmacion: string }) => datos.clave === datos.confirmacion,
  error: { path: ['confirmacion'], message: 'Las contraseñas no coinciden.' },
};

export function esquemaDeRestablecimiento(largoMinimo: number) {
  return z
    .object({
      token: z.string().min(1, 'El enlace no es válido.').max(200, 'El enlace no es válido.'),
      ...camposDeClaveNueva(largoMinimo),
    })
    .refine(confirmacionCoincide.check, confirmacionCoincide.error);
}

export type DatosDeRestablecimiento = z.input<ReturnType<typeof esquemaDeRestablecimiento>>;

export function esquemaDeCambioDeClave(largoMinimo: number) {
  return z
    .object({
      actual: z
        .string()
        .min(1, 'Ingrese su contraseña actual.')
        .max(LARGO_MAXIMO_DE_CLAVE, 'Ingrese su contraseña actual.'),
      ...camposDeClaveNueva(largoMinimo),
    })
    .refine(confirmacionCoincide.check, confirmacionCoincide.error)
    .refine((datos) => datos.actual !== datos.clave, {
      path: ['clave'],
      message: 'La contraseña nueva debe ser distinta de la actual.',
    });
}

export type DatosDeCambioDeClave = z.input<ReturnType<typeof esquemaDeCambioDeClave>>;

/**
 * Largo mínimo con que el servidor arma los esquemas: solo revisa la forma de la entrada. La política
 * completa la aplica el servidor con el parámetro vigente y los datos del usuario.
 */
export const LARGO_MINIMO_DE_FORMA = 1;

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

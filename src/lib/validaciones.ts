/**
 * Validaciones compartidas entre la interfaz y el servidor.
 *
 * El largo del motivo no está en las bases: 10 caracteres es un supuesto (PROGRESO.md), y cada
 * diálogo puede pedir otro mínimo.
 */

export const LARGO_MINIMO_DE_MOTIVO = 10;
export const LARGO_MAXIMO_DE_MOTIVO = 500;

/** Largo máximo de una contraseña: el mismo de Better Auth. */
export const LARGO_MAXIMO_DE_CLAVE = 128;

/**
 * Revisa una contraseña nueva contra la política (B.5; docs/08-seguridad.md, sección 1): largo
 * mínimo del parámetro `seguridad.clave_largo_minimo`, y distinta del correo y del nombre.
 * Devuelve el error para mostrar, o null.
 */
export function revisarClaveNueva(
  clave: string,
  datos: { largoMinimo: number; correo?: string | null; nombre?: string | null },
): string | null {
  if (clave.length < datos.largoMinimo) {
    return `La contraseña debe tener al menos ${datos.largoMinimo} caracteres.`;
  }
  if (clave.length > LARGO_MAXIMO_DE_CLAVE) {
    return `La contraseña puede tener hasta ${LARGO_MAXIMO_DE_CLAVE} caracteres.`;
  }
  const comparable = clave.trim().toLowerCase();
  const igualAUnDato = [datos.correo, datos.nombre].some(
    (dato) => dato && dato.trim().toLowerCase() === comparable,
  );
  if (igualAUnDato) return 'La contraseña no puede ser igual a su correo ni a su nombre.';
  return null;
}

/** Revisa el motivo de una acción que no se puede deshacer. Devuelve el error para mostrar, o null. */
export function validarMotivo(motivo: string, largoMinimo = LARGO_MINIMO_DE_MOTIVO): string | null {
  const largo = motivo.trim().length;
  if (largo === 0) return 'Indique el motivo.';
  if (largo < largoMinimo) return `El motivo debe tener al menos ${largoMinimo} caracteres.`;
  if (largo > LARGO_MAXIMO_DE_MOTIVO) {
    return `El motivo puede tener hasta ${LARGO_MAXIMO_DE_MOTIVO} caracteres.`;
  }
  return null;
}

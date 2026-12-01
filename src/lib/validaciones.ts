/**
 * Validaciones compartidas entre la interfaz y el servidor.
 *
 * El largo del motivo no está en las bases: 10 caracteres es un supuesto (PROGRESO.md), y cada
 * diálogo puede pedir otro mínimo.
 */

export const LARGO_MINIMO_DE_MOTIVO = 10;
export const LARGO_MAXIMO_DE_MOTIVO = 500;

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

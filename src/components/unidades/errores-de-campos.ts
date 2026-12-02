import type { FieldValues, Path, UseFormReturn } from 'react-hook-form';
import { toast } from 'sonner';

import type { ErrorDeRespuesta } from '@/server/errores';

/**
 * Muestra el rechazo de una acción: los errores de cada campo junto al campo, y el resto como
 * mensaje, con su código de referencia si es un error inesperado.
 */
export function aplicarErroresDeCampos<T extends FieldValues>(
  formulario: UseFormReturn<T, unknown, unknown>,
  error: ErrorDeRespuesta,
  campos: readonly Path<T>[],
): void {
  let mostrados = 0;
  for (const campo of campos) {
    const mensaje = error.campos?.[campo]?.[0];
    if (mensaje) {
      formulario.setError(campo, { message: mensaje });
      mostrados += 1;
    }
  }
  if (mostrados > 0) return;
  toast.error(
    error.tipo === 'ERROR_INTERNO' ? `${error.mensaje} Código: ${error.codigo}.` : error.mensaje,
  );
}

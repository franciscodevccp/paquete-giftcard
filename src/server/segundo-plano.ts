import { registro } from './registro';

/**
 * Trabajos en segundo plano dentro del proceso: lo que sigue a una respuesta sin que la respuesta lo
 * espere, como enviar el correo de recuperación de acceso. Si la respuesta esperara al proveedor de
 * correo, su demora delataría qué cuentas existen (docs/08-seguridad.md, sección 1). Un error queda
 * en el registro del servidor.
 */

// Uno por proceso, también si el módulo se carga más de una vez.
const proceso = globalThis as typeof globalThis & { trabajosEnSegundoPlano?: Set<Promise<void>> };
const pendientes = (proceso.trabajosEnSegundoPlano ??= new Set());

/** Sigue con `trabajo` sin esperarlo. `descripcion` lo identifica en el registro si falla. */
export function enSegundoPlano(trabajo: Promise<unknown>, descripcion: string): void {
  const seguido: Promise<void> = trabajo
    .then(() => undefined)
    .catch((error: unknown) => {
      registro.error({ err: error, trabajo: descripcion }, 'Falló un trabajo en segundo plano');
    })
    .finally(() => pendientes.delete(seguido));
  pendientes.add(seguido);
}

/** Espera los trabajos en segundo plano en curso, también los que estos agreguen. Para las pruebas. */
export async function terminarSegundoPlano(): Promise<void> {
  while (pendientes.size > 0) await Promise.all([...pendientes]);
}

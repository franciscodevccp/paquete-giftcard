import { useSyncExternalStore } from 'react';

const sinCambios = () => () => {};

/**
 * Verdadero cuando React ya maneja el formulario en el navegador. Antes, enviarlo lo mandaría como
 * un formulario común y se perdería lo escrito: los formularios de acceso activan su botón recién
 * entonces.
 */
export function useFormularioListo(): boolean {
  return useSyncExternalStore(
    sinCambios,
    () => true,
    () => false,
  );
}

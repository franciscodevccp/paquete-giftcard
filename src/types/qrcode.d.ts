/**
 * Tipos de `qrcode` 1.5.4, que no trae los suyos (docs/07-arquitectura-y-stack.md). Declaran solo
 * `create`, que usa el código QR de «Continuar en el teléfono» (O.5,
 * src/components/rendiciones/codigo-qr.tsx). El paquete es CommonJS.
 */
declare module 'qrcode' {
  export type NivelDeCorreccion = 'L' | 'M' | 'Q' | 'H';

  /** Los módulos del código: `size` por lado; `get(fila, columna)` es 1 en un módulo oscuro. */
  export type MatrizDeModulos = {
    readonly size: number;
    get(fila: number, columna: number): number;
  };

  export function create(
    texto: string,
    opciones?: { errorCorrectionLevel?: NivelDeCorreccion },
  ): { readonly modules: MatrizDeModulos; readonly version: number };
}

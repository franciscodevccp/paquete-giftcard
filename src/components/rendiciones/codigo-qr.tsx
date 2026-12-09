import { create } from 'qrcode';

/** Margen blanco alrededor del código, en módulos: el que pide la norma para leerlo bien. */
const MARGEN = 4;

/**
 * Código QR de una dirección, dibujado en el servidor como SVG (O.5, «Continuar en el teléfono»). Cada
 * módulo oscuro es un cuadrado de un trazo único, en negro sobre blanco en ambos temas, para que la
 * cámara del teléfono lo lea.
 */
export function CodigoQr({ texto, etiqueta }: { texto: string; etiqueta: string }) {
  const { modules: modulos } = create(texto, { errorCorrectionLevel: 'M' });
  const lado = modulos.size + MARGEN * 2;
  const trazos: string[] = [];
  for (let fila = 0; fila < modulos.size; fila += 1) {
    for (let columna = 0; columna < modulos.size; columna += 1) {
      if (modulos.get(fila, columna)) {
        trazos.push(`M${columna + MARGEN} ${fila + MARGEN}h1v1h-1z`);
      }
    }
  }
  return (
    <svg
      viewBox={`0 0 ${lado} ${lado}`}
      role="img"
      aria-label={etiqueta}
      shapeRendering="crispEdges"
      className="size-56 max-w-full rounded-md bg-white"
    >
      <rect width={lado} height={lado} fill="#fff" />
      <path d={trazos.join('')} fill="#000" />
    </svg>
  );
}

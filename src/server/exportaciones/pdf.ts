import pdfmake, { type DefinicionDePdf, type NodoDePdf } from 'pdfmake';

import { INSTITUCION, PLATAFORMA } from '@/lib/documentos';
import { formatearEntero, formatearFechaHora } from '@/lib/formato';
import { prepararMotor } from '@/server/pdf/motor';
import type { EncabezadoDeExportacion } from '@/server/servicios/exportaciones';

/**
 * Archivos PDF de las exportaciones (H.13, RN-126, RN-127). Arriba van la institución, el título,
 * los filtros aplicados, la fecha y hora de emisión y el usuario que lo emite; después, la tabla,
 * con su encabezado repetido en cada página y la fila «Total» al final. Va en hoja carta horizontal,
 * para que quepan las columnas de un reporte. Usa el motor de PDF de los documentos (fuentes del
 * paquete, sin acceso a URL ni a archivos locales), pero no es un documento verificable: no lleva
 * código de verificación.
 */

const GRIS = '#4b5563';
const ROJO = '#b91c1c';
const MARGEN = 36;

export type ColumnaDePdf<F> = {
  titulo: string;
  /** El texto de la celda, con el formato de la pantalla. */
  valor: (fila: F) => string;
  /** Alinea a la derecha, como las cantidades y los montos. */
  derecha?: boolean;
};

/** Una palabra de más caracteres que estos se puede partir en cualquier punto. */
const PALABRA_LARGA = /\S{25,}/;

/**
 * Cómo se parte el texto de una celda que no cabe en su columna. Un identificador, un folio, una
 * fecha o un monto, cortos y sin espacios, no se parten. Un texto con espacios se parte entre
 * palabras. Una palabra más larga, como un identificador de 50 caracteres, se parte donde haga
 * falta: entera, ensancharía su columna hasta sacar la tabla de la página.
 */
function particion(texto: string): { noWrap?: true; wordBreak?: 'break-all' } {
  if (PALABRA_LARGA.test(texto)) return { wordBreak: 'break-all' };
  return /\s/.test(texto) ? {} : { noWrap: true };
}

export type OpcionesDePdf<F> = {
  /** La fila «Total», con los totales de todas las filas (RN-126). */
  total?: F;
  /** El archivo sale de la DEMO: lo dice en cada página. */
  demo: boolean;
};

function encabezadoDePagina(demo: boolean): NodoDePdf {
  return {
    margin: [MARGEN, 16, MARGEN, 0],
    fontSize: 7.5,
    stack: [
      { text: INSTITUCION, bold: true },
      { text: PLATAFORMA, color: GRIS },
      ...(demo
        ? [{ text: 'Ambiente de demostración: datos ficticios', color: ROJO, bold: true }]
        : []),
    ],
  };
}

/** La definición de `pdfmake` del archivo. Separada para probarla sin generar el PDF. */
export function definicionDelPdf<F>(
  titulo: string,
  encabezado: EncabezadoDeExportacion,
  columnas: readonly ColumnaDePdf<F>[],
  filas: readonly F[],
  { total, demo }: OpcionesDePdf<F>,
): DefinicionDePdf {
  const filtros = encabezado.filtros.length > 0 ? encabezado.filtros.join('; ') : 'Sin filtros';
  const emision = `Emitido el ${formatearFechaHora(encabezado.emitidoEn)} por ${encabezado.emitidoPor}`;
  const celda = (texto: string, columna: ColumnaDePdf<F>, negrita: boolean) => ({
    text: texto,
    bold: negrita,
    alignment: columna.derecha ? 'right' : 'left',
    ...particion(texto),
  });
  const fila = (datos: F, negrita: boolean) =>
    columnas.map((columna) => celda(columna.valor(datos), columna, negrita));
  return {
    pageSize: 'LETTER',
    pageOrientation: 'landscape',
    pageMargins: [MARGEN, demo ? 58 : 50, MARGEN, 44],
    language: 'es-CL',
    info: {
      title: titulo,
      author: INSTITUCION,
      subject: emision,
      creator: PLATAFORMA,
      producer: PLATAFORMA,
      creationDate: encabezado.emitidoEn,
      modDate: encabezado.emitidoEn,
    },
    // Sin ligaduras, el texto que se copia del PDF conserva todas sus letras.
    defaultStyle: {
      font: 'Roboto',
      fontSize: 8.5,
      lineHeight: 1.15,
      fontFeatures: { liga: false },
    },
    header: encabezadoDePagina(demo),
    footer: (pagina: number, paginas: number): NodoDePdf => ({
      margin: [MARGEN, 14, MARGEN, 0],
      fontSize: 7.5,
      color: GRIS,
      columns: [
        { width: '*', text: `${titulo} · ${emision}` },
        { width: 'auto', text: `Página ${pagina} de ${paginas}` },
      ],
    }),
    content: [
      { text: titulo, fontSize: 14, bold: true },
      { text: `Filtros: ${filtros}`, margin: [0, 4, 0, 0] },
      { text: emision, color: GRIS, margin: [0, 2, 0, 0] },
      {
        text: `${formatearEntero(filas.length)} ${filas.length === 1 ? 'fila' : 'filas'}`,
        color: GRIS,
        margin: [0, 2, 0, 8],
      },
      {
        table: {
          headerRows: 1,
          dontBreakRows: true,
          // Cada columna mide lo que su contenido y, si no caben todas, se parten los textos largos
          // (`particion`). Con anchos «*», una palabra larga, como un identificador de 50
          // caracteres, ensanchaba todas esas columnas y sacaba la tabla de la página.
          widths: columnas.map(() => 'auto'),
          body: [
            columnas.map((columna) => celda(columna.titulo, columna, true)),
            ...filas.map((datos) => fila(datos, false)),
            ...(total ? [fila(total, true)] : []),
          ],
        },
        layout: 'lightHorizontalLines',
      },
    ],
  };
}

/** El PDF de la exportación. */
export async function armarPdf<F>(
  titulo: string,
  encabezado: EncabezadoDeExportacion,
  columnas: readonly ColumnaDePdf<F>[],
  filas: readonly F[],
  opciones: OpcionesDePdf<F>,
): Promise<Uint8Array<ArrayBuffer>> {
  prepararMotor();
  const archivo = await pdfmake
    .createPdf(definicionDelPdf(titulo, encabezado, columnas, filas, opciones))
    .getBuffer();
  return new Uint8Array(archivo);
}

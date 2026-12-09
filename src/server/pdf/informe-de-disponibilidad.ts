import pdfmake, { type DefinicionDePdf, type NodoDePdf } from 'pdfmake';

import { INSTITUCION, PLATAFORMA } from '@/lib/documentos';

import { prepararMotor } from './motor';

/**
 * PDF del informe mensual de disponibilidad (K.15; T10.3). Se arma al descargarlo con el contenido
 * guardado en el informe, que no cambia: los textos tal como se imprimen y su huella SHA-256, que
 * va al pie de cada página. No es un documento verificable de O.4: no lleva código ni QR.
 */

const GRIS = '#4b5563';
const ROJO = '#b91c1c';
const MARGEN = 48;

/** Los textos del informe, como se guardan en `informe_disponibilidad.contenido`. */
export type ContenidoDelInforme = {
  titulo: string;
  /** «Noviembre de 2026». */
  mes: string;
  /** «Del 01-11-2026 00:00 al 01-12-2026 00:00, hora de Chile». */
  periodo: string;
  /** «Generado el 01-12-2026 00:30 por la plataforma». */
  generado: string;
  /** «99,95 %: cumple la meta de 99 %», o por qué no hay cifra. */
  resultado: string;
  cifras: { etiqueta: string; valor: string }[];
  caidas: { desde: string; hasta: string; duracion: string }[];
  /** Lapsos sin respuesta que no caben en el informe. */
  caidasOmitidas: number;
  mantenciones: { titulo: string; ventana: string; autorizadaPor: string }[];
  metodo: string[];
  demo: boolean;
};

function tabla(encabezados: readonly string[], filas: readonly (readonly string[])[]): NodoDePdf {
  return {
    table: {
      headerRows: 1,
      dontBreakRows: true,
      widths: encabezados.map((_, indice) => (indice === 0 ? '*' : 'auto')),
      body: [encabezados.map((texto) => ({ text: texto, bold: true })), ...filas],
    },
    layout: 'lightHorizontalLines',
    margin: [0, 4, 0, 0],
  };
}

function seccion(titulo: string): NodoDePdf {
  return { text: titulo, fontSize: 11, bold: true, margin: [0, 14, 0, 2] };
}

/** La definición de `pdfmake` del informe. Separada para probarla sin generar el PDF. */
export function definicionDelInforme(
  contenido: ContenidoDelInforme,
  huella: string,
): DefinicionDePdf {
  return {
    pageSize: 'LETTER',
    pageOrientation: 'portrait',
    pageMargins: [MARGEN, contenido.demo ? 72 : 64, MARGEN, 56],
    language: 'es-CL',
    info: {
      title: `${contenido.titulo}: ${contenido.mes}`,
      author: INSTITUCION,
      subject: contenido.generado,
      creator: PLATAFORMA,
      producer: PLATAFORMA,
    },
    // Sin ligaduras, el texto que se copia del PDF conserva todas sus letras.
    defaultStyle: { font: 'Roboto', fontSize: 9.5, lineHeight: 1.2, fontFeatures: { liga: false } },
    header: {
      margin: [MARGEN, 24, MARGEN, 0],
      fontSize: 8,
      stack: [
        { text: INSTITUCION, bold: true },
        { text: PLATAFORMA, color: GRIS },
        ...(contenido.demo
          ? [{ text: 'Ambiente de demostración: datos ficticios', color: ROJO, bold: true }]
          : []),
      ],
    },
    footer: (pagina: number, paginas: number): NodoDePdf => ({
      margin: [MARGEN, 18, MARGEN, 0],
      fontSize: 7,
      color: GRIS,
      columns: [
        { width: '*', text: `Huella del contenido (SHA-256): ${huella}` },
        { width: 'auto', text: `Página ${pagina} de ${paginas}` },
      ],
    }),
    content: [
      { text: contenido.titulo, fontSize: 15, bold: true },
      { text: contenido.mes, fontSize: 12, margin: [0, 2, 0, 0] },
      { text: contenido.periodo, color: GRIS, margin: [0, 2, 0, 0] },
      { text: contenido.generado, color: GRIS, margin: [0, 2, 0, 0] },
      { text: contenido.resultado, fontSize: 12, bold: true, margin: [0, 12, 0, 0] },
      seccion('Resumen del mes'),
      tabla(
        ['Medida', 'Valor'],
        contenido.cifras.map(({ etiqueta, valor }) => [etiqueta, valor]),
      ),
      seccion('Lapsos sin respuesta'),
      contenido.caidas.length === 0
        ? { text: 'La plataforma respondió en todo el tiempo medido.' }
        : tabla(
            ['Desde', 'Hasta', 'Duración'],
            contenido.caidas.map(({ desde, hasta, duracion }) => [desde, hasta, duracion]),
          ),
      contenido.caidasOmitidas > 0
        ? {
            text: `Y ${contenido.caidasOmitidas} lapsos más, incluidos en las cifras.`,
            color: GRIS,
            margin: [0, 4, 0, 0],
          }
        : [],
      seccion('Mantenciones avisadas y autorizadas'),
      contenido.mantenciones.length === 0
        ? { text: 'No hubo mantenciones avisadas y autorizadas en el mes.' }
        : tabla(
            ['Mantención', 'Ventana', 'Autorizada por'],
            contenido.mantenciones.map(({ titulo, ventana, autorizadaPor }) => [
              titulo,
              ventana,
              autorizadaPor,
            ]),
          ),
      seccion('Cómo se mide'),
      { ul: contenido.metodo, margin: [0, 2, 0, 0] },
    ],
  };
}

/** El PDF del informe, con la huella de su contenido al pie de cada página. */
export async function generarPdfDelInforme(
  contenido: ContenidoDelInforme,
  huella: string,
): Promise<Uint8Array<ArrayBuffer>> {
  prepararMotor();
  const archivo = await pdfmake.createPdf(definicionDelInforme(contenido, huella)).getBuffer();
  return new Uint8Array(archivo);
}

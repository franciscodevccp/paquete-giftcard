import pdfmake, { type DefinicionDePdf, type NodoDePdf } from 'pdfmake';
import fuentes from 'pdfmake/build/vfs_fonts.js';

import type { ContenidoDeDocumento, TablaDelDocumento } from '@/lib/documentos';
import { formatearFechaHora } from '@/lib/formato';

/**
 * Motor de PDF (O.4; docs/07-arquitectura-y-stack.md, «Trampas conocidas»): arma con `pdfmake` la
 * plantilla común de los documentos que genera la plataforma. Encabezado con la institución y el
 * folio; título, emisión y usuario emisor; los datos del registro por secciones; la tabla de
 * tarjetas; una nota y el espacio para las firmas. Cada página lleva al pie el QR, el código de
 * verificación, la huella del contenido y su número.
 *
 * El documento no carga nada de afuera: las fuentes vienen en el paquete y las políticas de acceso
 * niegan toda URL y todo archivo local. Con la fecha de emisión como fecha de creación, el mismo
 * contenido da siempre el mismo archivo.
 */

const GRIS = '#4b5563';
const ROJO = '#b91c1c';
const MARGEN = 48;

let preparado = false;

/**
 * Carga las fuentes del paquete y niega toda URL y todo archivo local, una sola vez por proceso. Lo
 * usan también las exportaciones en PDF de los reportes (src/server/exportaciones/pdf.ts).
 */
export function prepararMotor(): void {
  if (preparado) return;
  const fuente = (archivo: string) => {
    const base64 = fuentes[archivo];
    if (!base64) throw new Error(`Falta la fuente ${archivo} en pdfmake`);
    return Buffer.from(base64, 'base64');
  };
  pdfmake.setFonts({
    Roboto: {
      normal: fuente('Roboto-Regular.ttf'),
      bold: fuente('Roboto-Medium.ttf'),
      italics: fuente('Roboto-Italic.ttf'),
      bolditalics: fuente('Roboto-MediumItalic.ttf'),
    },
  });
  pdfmake.setUrlAccessPolicy(() => false);
  pdfmake.setLocalAccessPolicy(() => false);
  preparado = true;
}

function encabezado(contenido: ContenidoDeDocumento): NodoDePdf {
  return {
    margin: [MARGEN, 26, MARGEN, 0],
    columns: [
      {
        width: '*',
        fontSize: 8,
        stack: [
          { text: contenido.institucion, bold: true },
          { text: contenido.plataforma, color: GRIS },
          ...(contenido.demo
            ? [{ text: 'Ambiente de demostración: datos ficticios', color: ROJO, bold: true }]
            : []),
        ],
      },
      { width: 'auto', text: contenido.folio, bold: true, fontSize: 10, alignment: 'right' },
    ],
  };
}

function pie(contenido: ContenidoDeDocumento, huella: string) {
  const direccion = contenido.urlDeVerificacion.split('?')[0] ?? contenido.urlDeVerificacion;
  return (pagina: number, total: number): NodoDePdf => ({
    margin: [MARGEN, 12, MARGEN, 0],
    columns: [
      { width: 64, qr: contenido.urlDeVerificacion, fit: 64, eccLevel: 'M' },
      {
        width: '*',
        margin: [12, 0, 0, 0],
        fontSize: 7.5,
        color: GRIS,
        stack: [
          {
            text: `Código de verificación: ${contenido.codigo}`,
            fontSize: 9.5,
            bold: true,
            color: '#111827',
          },
          `Verifique este documento en ${direccion} con el código, o escanee el QR.`,
          `Huella del contenido (SHA-256): ${huella}`,
          `${contenido.titulo} ${contenido.folio} · Página ${pagina} de ${total}`,
        ],
      },
    ],
  });
}

function tablaDeTarjetas(tabla: TablaDelDocumento): NodoDePdf {
  const alineacion = (indice: number) => (tabla.columnas[indice]?.derecha ? 'right' : 'left');
  const fila = (celdas: readonly string[], negrita: boolean) =>
    celdas.map((texto, indice) => ({ text: texto, bold: negrita, alignment: alineacion(indice) }));
  return [
    { text: tabla.titulo, fontSize: 11, bold: true, margin: [0, 12, 0, 4] },
    {
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: tabla.columnas.map((columna) => (columna.expandir ? '*' : 'auto')),
        body: [
          fila(
            tabla.columnas.map((columna) => columna.titulo),
            true,
          ),
          ...tabla.filas.map((celdas) => fila(celdas, false)),
          ...(tabla.total ? [fila(tabla.total, true)] : []),
        ],
      },
      layout: 'lightHorizontalLines',
    },
  ];
}

function firmas(contenido: ContenidoDeDocumento): NodoDePdf {
  if (contenido.firmas.length === 0) return [];
  return {
    unbreakable: true,
    margin: [0, 56, 0, 0],
    columnGap: 32,
    columns: contenido.firmas.map((firma) => ({
      width: '*',
      stack: [
        { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 200, y2: 0, lineWidth: 0.7 }] },
        { text: firma.nombre, bold: true, margin: [0, 4, 0, 0] },
        { text: firma.rol, color: GRIS },
      ],
    })),
  };
}

/** La definición de `pdfmake` del documento. Separada para probarla sin generar el archivo. */
export function definicionDelDocumento(
  contenido: ContenidoDeDocumento,
  huella: string,
): DefinicionDePdf {
  const emitido = new Date(contenido.emitidoEn);
  return {
    pageSize: 'LETTER',
    pageMargins: [MARGEN, 76, MARGEN, 104],
    language: 'es-CL',
    info: {
      title: `${contenido.titulo} ${contenido.folio}`,
      author: contenido.institucion,
      subject: `Código de verificación ${contenido.codigo}`,
      creator: contenido.plataforma,
      producer: contenido.plataforma,
      creationDate: emitido,
      modDate: emitido,
    },
    // Sin ligaduras, el texto que se copia del PDF conserva todas sus letras («verificación»).
    defaultStyle: { font: 'Roboto', fontSize: 9.5, lineHeight: 1.2, fontFeatures: { liga: false } },
    header: encabezado(contenido),
    footer: pie(contenido, huella),
    content: [
      { text: contenido.titulo, fontSize: 16, bold: true },
      { text: `Folio ${contenido.folio}`, fontSize: 11, margin: [0, 2, 0, 0] },
      {
        text: `Emitido el ${formatearFechaHora(emitido)} · Usuario emisor: ${contenido.emisor}`,
        color: GRIS,
        margin: [0, 2, 0, 8],
      },
      ...contenido.secciones.map((seccion) => [
        { text: seccion.titulo, fontSize: 11, bold: true, margin: [0, 8, 0, 4] },
        {
          layout: 'noBorders',
          table: {
            widths: [150, '*'],
            body: seccion.datos.map((dato) => [
              { text: dato.etiqueta, color: GRIS },
              { text: dato.valor },
            ]),
          },
        },
      ]),
      tablaDeTarjetas(contenido.tabla),
      contenido.nota ? { text: contenido.nota, margin: [0, 10, 0, 0] } : [],
      firmas(contenido),
    ],
  };
}

/** El PDF del documento, con la huella de su contenido al pie de cada página. */
export async function generarPdf(
  contenido: ContenidoDeDocumento,
  huella: string,
): Promise<Uint8Array> {
  prepararMotor();
  const archivo = await pdfmake.createPdf(definicionDelDocumento(contenido, huella)).getBuffer();
  return new Uint8Array(archivo.buffer, archivo.byteOffset, archivo.byteLength);
}

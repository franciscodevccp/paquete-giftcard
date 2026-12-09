import type { NodoDePdf } from 'pdfmake';
import { renderToStaticMarkup } from 'react-dom/server';
import { readSheet } from 'read-excel-file/node';
import { describe, expect, test } from 'vitest';

import { ExportarReporte } from '@/components/reportes/exportar-reporte';
import { armarExcel, type ColumnaDeExcel } from '@/server/exportaciones/excel';
import { armarPdf, definicionDelPdf } from '@/server/exportaciones/pdf';
import {
  columnasDeExcelDelReporte,
  columnasDePdfDelReporte,
  filaDeTotales,
} from '@/server/exportaciones/reportes';
import type { ColumnaDelReporte, FilaDeReporte } from '@/server/reportes/definicion';
import type { EncabezadoDeExportacion } from '@/server/servicios/exportaciones';

/**
 * Archivos de los reportes exportados (T9.3: H.12, H.13; RN-126, RN-127): el Excel y el PDF llevan
 * el encabezado, las mismas columnas de la pantalla con el formato de su tipo y la fila «Total», y
 * el Excel neutraliza las fórmulas (docs/08-seguridad.md, sección 4).
 */

const ENCABEZADO: EncabezadoDeExportacion = {
  filtros: [
    'Período según la fecha de asignación: del 01-12-2026 al 07-12-2026',
    'Estado de la asignación: Emitida',
  ],
  // 12:00 del 9 de diciembre en Chile.
  emitidoEn: new Date('2026-12-09T15:00:00.000Z'),
  emitidoPor: 'Auditora de prueba',
};

const COLUMNAS: ColumnaDelReporte[] = [
  {
    clave: 'identificador',
    titulo: 'Identificador',
    tipo: 'texto',
    ordenable: true,
    totalizar: false,
  },
  { clave: 'estado', titulo: 'Estado', tipo: 'estado', ordenable: false, totalizar: false },
  {
    clave: 'fecha',
    titulo: 'Fecha de asignación',
    tipo: 'fechaHora',
    ordenable: true,
    totalizar: false,
  },
  { clave: 'entrega', titulo: 'Fecha de entrega', tipo: 'dia', ordenable: true, totalizar: false },
  {
    clave: 'cantidad',
    titulo: 'Cantidad de tarjetas',
    tipo: 'entero',
    ordenable: true,
    totalizar: true,
  },
  { clave: 'monto', titulo: 'Monto asignado', tipo: 'monto', ordenable: true, totalizar: true },
];

const FILAS: FilaDeReporte[] = [
  {
    clave: 'a',
    celdas: {
      identificador: 'GC-0001',
      estado: { etiqueta: 'Entregada', tono: 'exito' },
      // 23:30 del 30 de noviembre en Chile.
      fecha: new Date('2026-12-01T02:30:00.000Z'),
      entrega: new Date('2026-12-02T00:00:00.000Z'),
      cantidad: 1,
      monto: 40_000,
    },
    enlaces: { identificador: '/tarjetas/a' },
  },
  {
    clave: 'b',
    celdas: {
      identificador: 'GC-0002',
      estado: { etiqueta: 'Emitida', tono: 'informacion' },
      fecha: new Date('2026-12-03T13:00:00.000Z'),
      entrega: null,
      cantidad: 2,
      monto: 1_234_567,
    },
    enlaces: {},
  },
];

const TOTAL = filaDeTotales(COLUMNAS, { cantidad: 3, monto: 1_274_567 });

async function leerExcel(archivo: Uint8Array) {
  return readSheet(Buffer.from(archivo));
}

/** Los textos de un nodo de `pdfmake`, en orden, para buscar en la definición del PDF. */
function textos(nodo: NodoDePdf | undefined): string[] {
  if (nodo === undefined) return [];
  if (typeof nodo === 'string') return [nodo];
  if (Array.isArray(nodo)) return nodo.flatMap((hijo: NodoDePdf) => textos(hijo));
  return Object.values(nodo).flatMap((valor) =>
    typeof valor === 'string' || typeof valor === 'object' ? textos(valor as NodoDePdf) : [],
  );
}

describe('H.12 exportación a Excel', () => {
  test('H.12 RN-127 las celdas de texto que empiezan con =, +, -, @, una tabulación o un retorno llevan un apóstrofo delante, y las demás quedan iguales', async () => {
    const valores = [
      '=HYPERLINK("https://ejemplo.cl")',
      '+56 9 1234 5678',
      '-2+3',
      '@SUMA(A1:A2)',
      '\t=1+1',
      '\r=1+1',
      'Texto - con guion',
      '— sin dato',
    ];
    const columnas: ColumnaDeExcel<string>[] = [{ titulo: 'Texto', ancho: 30, valor: (v) => v }];
    const hoja = await leerExcel(await armarExcel('Prueba', ENCABEZADO, columnas, valores));

    const titulos = hoja.findIndex((fila) => fila[0] === 'Texto');
    const leidos = hoja.slice(titulos + 1).map((fila) => fila[0]);
    expect(leidos.slice(0, 4)).toEqual([
      `'=HYPERLINK("https://ejemplo.cl")`,
      "'+56 9 1234 5678",
      "'-2+3",
      "'@SUMA(A1:A2)",
    ]);
    // La tabulación y el retorno quedan después del apóstrofo.
    expect(leidos[4]).toMatch(/^'\s=1\+1$/);
    expect(leidos[5]).toMatch(/^'\s=1\+1$/);
    expect(leidos.slice(6)).toEqual(['Texto - con guion', '— sin dato']);
  });

  test('H.12 RN-126 RN-127 el reporte en Excel trae el encabezado, las columnas de la pantalla con el formato de su tipo y la fila «Total» al final', async () => {
    const hoja = await leerExcel(
      await armarExcel(
        'Reporte de tarjetas asignadas',
        ENCABEZADO,
        columnasDeExcelDelReporte(COLUMNAS),
        FILAS,
        TOTAL,
      ),
    );

    expect(hoja.map((fila) => fila[0]).slice(0, 4)).toEqual([
      'Reporte de tarjetas asignadas',
      'Filtros: Período según la fecha de asignación: del 01-12-2026 al 07-12-2026; Estado de la asignación: Emitida',
      'Emitido el 09-12-2026 12:00 por Auditora de prueba',
      '2 filas',
    ]);
    const titulos = hoja.findIndex((fila) => fila[0] === 'Identificador');
    expect(hoja.slice(titulos)).toEqual([
      [
        'Identificador',
        'Estado',
        'Fecha de asignación',
        'Fecha de entrega',
        'Cantidad de tarjetas',
        'Monto asignado',
      ],
      [
        'GC-0001',
        'Entregada',
        // 23:30 del 30 de noviembre en Chile, como la ve la planilla.
        new Date('2026-11-30T23:30:00.000Z'),
        new Date('2026-12-02T00:00:00.000Z'),
        1,
        40_000,
      ],
      ['GC-0002', 'Emitida', new Date('2026-12-03T10:00:00.000Z'), null, 2, 1_234_567],
      ['Total', null, null, null, 3, 1_274_567],
    ]);
  });

  test('H.12 RN-127 con una sola fila, el encabezado dice «1 fila»', async () => {
    const hoja = await leerExcel(
      await armarExcel(
        'Prueba',
        ENCABEZADO,
        columnasDeExcelDelReporte(COLUMNAS),
        FILAS.slice(0, 1),
      ),
    );
    expect(hoja[3]?.[0]).toBe('1 fila');
  });
});

describe('H.13 exportación a PDF', () => {
  test('H.13 RN-126 RN-127 el PDF lleva el título, los filtros, la fecha y hora de emisión y el usuario, y la tabla repite su encabezado en cada página y termina con la fila «Total»', () => {
    const definicion = definicionDelPdf(
      'Reporte de tarjetas asignadas',
      ENCABEZADO,
      columnasDePdfDelReporte(COLUMNAS),
      FILAS,
      { total: TOTAL, demo: false },
    );

    expect(definicion).toMatchObject({ pageSize: 'LETTER', pageOrientation: 'landscape' });
    expect(definicion.info).toMatchObject({
      title: 'Reporte de tarjetas asignadas',
      creationDate: ENCABEZADO.emitidoEn,
    });
    const [titulo, filtros, emision, cantidad, tabla] = definicion.content as Array<
      Record<string, unknown>
    >;
    expect(titulo?.text).toBe('Reporte de tarjetas asignadas');
    expect(filtros?.text).toBe(
      'Filtros: Período según la fecha de asignación: del 01-12-2026 al 07-12-2026; Estado de la asignación: Emitida',
    );
    expect(emision?.text).toBe('Emitido el 09-12-2026 12:00 por Auditora de prueba');
    expect(cantidad?.text).toBe('2 filas');

    const { headerRows, widths, body } = tabla?.table as {
      headerRows: number;
      widths: string[];
      body: Array<Array<{ text: string; bold: boolean; alignment: string; noWrap?: boolean }>>;
    };
    expect(headerRows).toBe(1);
    // Cada columna mide lo que su contenido: ninguna toma un ancho fijo ni el que sobra.
    expect(widths).toEqual(['auto', 'auto', 'auto', 'auto', 'auto', 'auto']);
    expect(body.map((fila) => fila.map((celda) => celda.text))).toEqual([
      [
        'Identificador',
        'Estado',
        'Fecha de asignación',
        'Fecha de entrega',
        'Cantidad de tarjetas',
        'Monto asignado',
      ],
      ['GC-0001', 'Entregada', '30-11-2026 23:30', '02-12-2026', '1', '$40.000'],
      ['GC-0002', 'Emitida', '03-12-2026 10:00', '—', '2', '$1.234.567'],
      ['Total', '', '', '', '3', '$1.274.567'],
    ]);
    // Las cantidades y los montos van a la derecha, y la fila «Total», en negrita.
    expect(body[1]?.map((celda) => celda.alignment)).toEqual([
      'left',
      'left',
      'left',
      'left',
      'right',
      'right',
    ]);
    expect(body.at(-1)?.every((celda) => celda.bold)).toBe(true);
    expect(body[1]?.some((celda) => celda.bold)).toBe(false);
    // Un identificador, una fecha o un monto no se parte en dos líneas; un texto con espacios sí.
    expect(body[1]?.map((celda) => celda.noWrap === true)).toEqual([
      true,
      true,
      false,
      true,
      true,
      true,
    ]);

    // Cada página lleva la institución arriba y su número al pie.
    expect(textos(definicion.header)).toContain(
      'Servicio Nacional de Protección Especializada a la Niñez y Adolescencia',
    );
    expect(textos(definicion.footer?.(2, 5))).toContain('Página 2 de 5');
    expect(textos(definicion.header)).not.toContain('Ambiente de demostración: datos ficticios');
  });

  test('H.13 una palabra de más de 24 caracteres, como un identificador de 50, se parte donde haga falta para que la tabla no salga de la página', () => {
    const largo = 'ABCDEFGHIJKLMNOPQRSTUVWXYZABCDEFGHIJKLMNOPQRSTUVWX';
    const fila = (clave: string, identificador: string): FilaDeReporte => ({
      clave,
      celdas: { identificador },
      enlaces: {},
    });
    const definicion = definicionDelPdf(
      'Prueba',
      ENCABEZADO,
      columnasDePdfDelReporte(COLUMNAS),
      [fila('largo', largo), fila('veinticuatro', largo.slice(0, 24))],
      { demo: false },
    );
    const tabla = (definicion.content as Array<Record<string, unknown>>)[4]?.table as {
      body: Array<Array<{ text: string; noWrap?: boolean; wordBreak?: string }>>;
    };

    expect(tabla.body[1]?.[0]).toMatchObject({ text: largo, wordBreak: 'break-all' });
    expect(tabla.body[1]?.[0]?.noWrap).toBeUndefined();
    expect(tabla.body[2]?.[0]).toMatchObject({ text: largo.slice(0, 24), noWrap: true });
    expect(tabla.body[2]?.[0]?.wordBreak).toBeUndefined();
  });

  test('H.13 en la DEMO, cada página dice que los datos son ficticios', () => {
    const definicion = definicionDelPdf(
      'Prueba',
      ENCABEZADO,
      columnasDePdfDelReporte(COLUMNAS),
      [],
      {
        total: TOTAL,
        demo: true,
      },
    );
    expect(textos(definicion.header)).toContain('Ambiente de demostración: datos ficticios');
  });

  test('H.13 el reporte se genera como PDF', async () => {
    const archivo = await armarPdf('Prueba', ENCABEZADO, columnasDePdfDelReporte(COLUMNAS), FILAS, {
      total: TOTAL,
      demo: false,
    });
    expect(Buffer.from(archivo.subarray(0, 5)).toString('latin1')).toBe('%PDF-');
  });
});

describe('H.12 H.13 botones de exportación', () => {
  test('H.12 H.13 los dos botones descargan el reporte, y un motivo que comparten se dice una sola vez', () => {
    const habilitados = renderToStaticMarkup(
      <ExportarReporte
        excel={{ href: '/api/exportaciones/reportes/r/excel', motivo: null }}
        pdf={{ href: '/api/exportaciones/reportes/r/pdf', motivo: null }}
      />,
    );
    expect(habilitados).toContain('Exportar a Excel');
    expect(habilitados).toContain('Exportar a PDF');
    expect(habilitados).not.toContain('disabled=""');
    expect(habilitados).not.toMatch(/<p[ >]/);

    const sinFilas = 'No hay filas que exportar con estos parámetros.';
    const vacios = renderToStaticMarkup(
      <ExportarReporte
        excel={{ href: '/excel', motivo: sinFilas }}
        pdf={{ href: '/pdf', motivo: sinFilas }}
      />,
    );
    expect(vacios.match(/disabled=""/g)).toHaveLength(2);
    expect(vacios.split(sinFilas)).toHaveLength(2);
    expect(vacios.match(/aria-describedby="motivo-de-exportacion-excel"/g)).toHaveLength(2);

    const soloPdf = 'El PDF admite hasta 5.000 filas y el reporte tiene 5.001.';
    const distintos = renderToStaticMarkup(
      <ExportarReporte
        excel={{ href: '/excel', motivo: null }}
        pdf={{ href: '/pdf', motivo: soloPdf }}
      />,
    );
    expect(distintos.match(/disabled=""/g)).toHaveLength(1);
    expect(distintos).toContain(`id="motivo-de-exportacion-pdf"`);
    expect(distintos).toContain(soloPdf);
  });
});

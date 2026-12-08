import writeXlsxFile, { type Cell, type Row, type SheetData } from 'write-excel-file/node';

import { horaDeChileComoUtc } from '@/lib/fechas';
import { formatearEntero, formatearFechaHora } from '@/lib/formato';
import type { EncabezadoDeExportacion } from '@/server/servicios/exportaciones';

/**
 * Archivos de Excel de las exportaciones (RN-126, RN-127). Arriba van el título, los filtros, la
 * fecha y hora de emisión y el usuario; después, la tabla. Los textos van como texto, nunca como
 * fórmula, y las fechas en hora de Chile.
 */

export type ColumnaDeExcel<F> = {
  titulo: string;
  /** Ancho, en caracteres. */
  ancho: number;
  valor: (fila: F) => string | number | Date | null;
  /**
   * Cómo se lee el valor. Por defecto, una fecha es un instante, que se muestra con su hora en Chile.
   * `dia`: una fecha sin hora (`@db.Date`), como la de adquisición. `monto`: pesos, sin decimales.
   */
  formato?: 'dia' | 'monto';
};

/** Caracteres de control que no caben en el XML de una planilla. */
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g;

function celda(valor: string | number | Date | null, formato?: 'dia' | 'monto'): Cell {
  if (valor === null) return null;
  if (valor instanceof Date) {
    // Una fecha sin hora llega a medianoche UTC: pasarla a hora de Chile la correría al día anterior.
    if (formato === 'dia') return { value: valor, type: Date, format: 'dd-mm-yyyy' };
    return { value: horaDeChileComoUtc(valor), type: Date, format: 'dd-mm-yyyy hh:mm:ss' };
  }
  if (typeof valor === 'number') {
    return { value: valor, type: Number, format: formato === 'monto' ? '"$"#,##0' : '#,##0' };
  }
  return { value: valor.replace(CONTROL, ''), type: String };
}

const NEGRITA = { fontWeight: 'bold' } as const;

export async function armarExcel<F>(
  titulo: string,
  encabezado: EncabezadoDeExportacion,
  columnas: readonly ColumnaDeExcel<F>[],
  filas: readonly F[],
): Promise<Uint8Array<ArrayBuffer>> {
  const filtros = encabezado.filtros.length > 0 ? encabezado.filtros.join('; ') : 'Sin filtros';
  const datos: SheetData = [
    [{ value: titulo, type: String, fontWeight: 'bold', fontSize: 14 }],
    [{ value: `Filtros: ${filtros}`.replace(CONTROL, ''), type: String }],
    [
      {
        value: `Emitido el ${formatearFechaHora(encabezado.emitidoEn)} por ${encabezado.emitidoPor}`,
        type: String,
      },
    ],
    [{ value: `${formatearEntero(filas.length)} filas`, type: String }],
    [null],
    columnas.map((columna): Cell => ({ value: columna.titulo, type: String, ...NEGRITA })),
    ...filas.map((fila): Row =>
      columnas.map((columna) => celda(columna.valor(fila), columna.formato)),
    ),
  ];
  const archivo = await writeXlsxFile(datos, {
    sheet: titulo.slice(0, 31),
    columns: columnas.map((columna) => ({ width: columna.ancho })),
    stickyRowsCount: 6,
  }).toBuffer();
  return new Uint8Array(archivo);
}

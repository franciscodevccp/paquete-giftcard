import writeXlsxFile, { type Cell, type Row, type SheetData } from 'write-excel-file/node';

import { horaDeChileComoUtc } from '@/lib/fechas';
import { formatearEntero, formatearFechaHora } from '@/lib/formato';
import type { EncabezadoDeExportacion } from '@/server/servicios/exportaciones';

/**
 * Archivos de Excel de las exportaciones (RN-126, RN-127). Arriba van el título, los filtros, la
 * fecha y hora de emisión y el usuario; después, la tabla, y al final la fila «Total» si la hay. Los
 * textos van como texto, nunca como fórmula, y las fechas en hora de Chile.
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

/** Con qué empieza una fórmula; la tabulación y el retorno pueden ir antes de ella. */
const INICIO_DE_FORMULA = /^[=+\-@\t\r]/;

/**
 * Un texto para una celda, sin caracteres de control. Si empieza como una fórmula, lleva un
 * apóstrofo delante (docs/08-seguridad.md, sección 4): así tampoco se lee como fórmula si la persona
 * edita la celda o guarda el archivo como CSV.
 */
function texto(valor: string): string {
  const limpio = valor.replace(CONTROL, '');
  return INICIO_DE_FORMULA.test(limpio) ? `'${limpio}` : limpio;
}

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
  return { value: texto(valor), type: String };
}

const NEGRITA = { fontWeight: 'bold' } as const;

export async function armarExcel<F>(
  titulo: string,
  encabezado: EncabezadoDeExportacion,
  columnas: readonly ColumnaDeExcel<F>[],
  filas: readonly F[],
  /** La fila «Total», en negrita al final de la tabla (RN-126). */
  total?: F,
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
    [
      {
        value: `${formatearEntero(filas.length)} ${filas.length === 1 ? 'fila' : 'filas'}`,
        type: String,
      },
    ],
    [null],
    columnas.map((columna): Cell => ({ value: columna.titulo, type: String, ...NEGRITA })),
    ...filas.map((fila): Row =>
      columnas.map((columna) => celda(columna.valor(fila), columna.formato)),
    ),
    ...(total === undefined
      ? []
      : [
          columnas.map((columna): Cell => {
            const valor = celda(columna.valor(total), columna.formato);
            return valor && { ...valor, ...NEGRITA };
          }),
        ]),
  ];
  const archivo = await writeXlsxFile(datos, {
    sheet: titulo.slice(0, 31),
    columns: columnas.map((columna) => ({ width: columna.ancho })),
    stickyRowsCount: 6,
  }).toBuffer();
  return new Uint8Array(archivo);
}

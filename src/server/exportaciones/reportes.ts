import {
  esColumnaNumerica,
  esEstadoDeCelda,
  textoDeCelda,
  type TipoDeColumna,
} from '@/lib/reportes';
import type { ColumnaDelReporte, FilaDeReporte } from '@/server/reportes/definicion';
import type { ReporteExportado } from '@/server/servicios/exportacion-de-reportes';

import { armarExcel, type ColumnaDeExcel } from './excel';
import { armarPdf, type ColumnaDePdf } from './pdf';
import { MIME_DE_EXCEL, nombreDeArchivo } from './respuesta';

/**
 * Archivos de un reporte exportado (H.12, H.13): las mismas columnas de la pantalla, en el mismo
 * orden y con el formato de su tipo, y la fila «Total» al final (RN-126). La ruta de
 * src/app/api/exportaciones/reportes/ entrega lo que arma `archivoDelReporte`.
 */

const CLAVE_DEL_TOTAL = '__total__';

/** La fila «Total» del reporte: el título en la primera columna y los totales en las suyas. */
export function filaDeTotales(
  columnas: readonly ColumnaDelReporte[],
  totales: Readonly<Record<string, number>>,
): FilaDeReporte {
  const [primera] = columnas;
  return {
    clave: CLAVE_DEL_TOTAL,
    celdas: { ...(primera ? { [primera.clave]: 'Total' } : {}), ...totales },
    enlaces: {},
  };
}

/** Ancho en Excel, en caracteres, según el tipo; nunca menor que el título. */
const ANCHO_EN_EXCEL: Record<TipoDeColumna, number> = {
  texto: 36,
  entero: 12,
  monto: 16,
  dia: 12,
  fechaHora: 18,
  estado: 16,
};

export function columnasDeExcelDelReporte(
  columnas: readonly ColumnaDelReporte[],
): ColumnaDeExcel<FilaDeReporte>[] {
  return columnas.map((columna) => ({
    titulo: columna.titulo,
    ancho: Math.max(ANCHO_EN_EXCEL[columna.tipo], columna.titulo.length + 2),
    valor: (fila) => {
      const valor = fila.celdas[columna.clave] ?? null;
      return esEstadoDeCelda(valor) ? valor.etiqueta : valor;
    },
    ...(columna.tipo === 'dia' ? { formato: 'dia' as const } : {}),
    ...(columna.tipo === 'monto' ? { formato: 'monto' as const } : {}),
  }));
}

export function columnasDePdfDelReporte(
  columnas: readonly ColumnaDelReporte[],
): ColumnaDePdf<FilaDeReporte>[] {
  return columnas.map((columna) => ({
    titulo: columna.titulo,
    // Como en la pantalla: una celda vacía muestra «—», salvo en la fila «Total».
    valor: (fila) =>
      textoDeCelda(columna.tipo, fila.celdas[columna.clave] ?? null) ??
      (fila.clave === CLAVE_DEL_TOTAL ? '' : '—'),
    derecha: esColumnaNumerica(columna.tipo),
  }));
}

export type ArchivoDelReporte = { archivo: Uint8Array<ArrayBuffer>; nombre: string; mime: string };

/**
 * El archivo del reporte exportado, con su nombre y su tipo:
 * `reporte-tarjetas-asignadas-2026-12-09-1530.xlsx` o `.pdf`. `demo` marca cada página del PDF como
 * del ambiente de demostración.
 */
export async function archivoDelReporte(
  exportado: ReporteExportado,
  { demo }: { demo: boolean },
): Promise<ArchivoDelReporte> {
  const { formato, clave, titulo, columnas, filas, totales, encabezado } = exportado;
  const total = filaDeTotales(columnas, totales);
  const base = `reporte-${clave}`;
  if (formato === 'pdf') {
    return {
      archivo: await armarPdf(titulo, encabezado, columnasDePdfDelReporte(columnas), filas, {
        total,
        demo,
      }),
      nombre: nombreDeArchivo(base, encabezado.emitidoEn, 'pdf'),
      mime: 'application/pdf',
    };
  }
  return {
    archivo: await armarExcel(
      titulo,
      encabezado,
      columnasDeExcelDelReporte(columnas),
      filas,
      total,
    ),
    nombre: nombreDeArchivo(base, encabezado.emitidoEn),
    mime: MIME_DE_EXCEL,
  };
}

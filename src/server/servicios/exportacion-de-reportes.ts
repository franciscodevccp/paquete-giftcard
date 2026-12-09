import { z } from 'zod';

import { formatearEntero } from '@/lib/formato';
import type { ContextoDeServicio } from '@/server/acciones/cliente';
import {
  describirParametrosDeReporte,
  entradaDelReporte,
  PERMISO_DE_REPORTES,
} from '@/server/consultas/reportes';
import { ErrorDeNegocio, ErrorNoEncontrado } from '@/server/errores';
import { exigirPermiso } from '@/server/permisos/verificar';
import { buscarReporte } from '@/server/reportes/catalogo';
import type { ColumnaDelReporte, FilaDeReporte } from '@/server/reportes/definicion';
import { leerParametrosDeReporte, periodoInvertido } from '@/server/reportes/parametros';

import { MAXIMO_DE_FILAS_EXPORTADAS, type EncabezadoDeExportacion } from './exportaciones';

/**
 * Exportación de un reporte a Excel o a PDF (H.12, H.13; RN-126, RN-127 y RN-128): las mismas filas,
 * el mismo orden y los mismos totales que la pantalla, con los parámetros de su URL, pero todas las
 * páginas. Exige `reportes.ver`, y la acción, `reportes.exportar`: el alcance es el de los dos
 * permisos a la vez (docs/08-seguridad.md: una exportación sigue las reglas de la pantalla de la que
 * sale). El servicio lee las filas y anota el evento `EXPORTAR`; src/server/exportaciones/reportes.ts
 * arma el archivo.
 */

export const FORMATOS_DE_EXPORTACION = ['excel', 'pdf'] as const;
export type FormatoDeExportacion = (typeof FORMATOS_DE_EXPORTACION)[number];

const NOMBRES_DE_FORMATO: Record<FormatoDeExportacion, string> = { excel: 'Excel', pdf: 'PDF' };

/**
 * Filas que admite un PDF (supuesto de T9.3): sin carga, el motor tarda cerca de un milisegundo por
 * fila y la DEMO tiene un solo proceso, así que un PDF de 5.000 filas, de 200 a 300 páginas, tarda
 * unos 5 segundos. El archivo de Excel admite las 30.000 de las demás exportaciones.
 */
export const MAXIMO_DE_FILAS_EN_PDF = 5_000;

const MAXIMO_DE_FILAS: Record<FormatoDeExportacion, number> = {
  excel: MAXIMO_DE_FILAS_EXPORTADAS,
  pdf: MAXIMO_DE_FILAS_EN_PDF,
};

export const esquemaDeExportacionDeReporte = z.object({
  reporte: z.string().max(100),
  formato: z.enum(FORMATOS_DE_EXPORTACION, 'Elija Excel o PDF.'),
  /** Los parámetros de la URL de la pantalla: se leen y se validan igual que en ella. */
  parametros: z.record(z.string().max(50), z.string().max(500)),
});

export type ExportacionDeReporte = z.output<typeof esquemaDeExportacionDeReporte>;

function mensajeDeTamano(formato: FormatoDeExportacion, total: number): string {
  const maximo = formatearEntero(MAXIMO_DE_FILAS[formato]);
  const tiene = formatearEntero(total);
  if (formato === 'excel') {
    return `El archivo de Excel admite hasta ${maximo} filas y el reporte tiene ${tiene}. Acote el período u otro parámetro.`;
  }
  const aExcel = total <= MAXIMO_DE_FILAS.excel ? ', o expórtelo a Excel' : '';
  return `El PDF admite hasta ${maximo} filas y el reporte tiene ${tiene}. Acote el período u otro parámetro${aExcel}.`;
}

/**
 * Por qué no se puede exportar el reporte en ese formato, o null si se puede. La pantalla lo
 * muestra junto al botón, que queda desactivado.
 */
export function motivoParaNoExportarReporte(
  formato: FormatoDeExportacion,
  total: number,
  conPeriodoInvertido: boolean,
): string | null {
  if (conPeriodoInvertido) return 'Corrija el período para exportar el reporte.';
  if (total === 0) return 'No hay filas que exportar con estos parámetros.';
  return total > MAXIMO_DE_FILAS[formato] ? mensajeDeTamano(formato, total) : null;
}

/** Lo que necesita src/server/exportaciones/reportes.ts para armar el archivo. */
export type ReporteExportado = {
  formato: FormatoDeExportacion;
  clave: string;
  titulo: string;
  columnas: readonly ColumnaDelReporte[];
  filas: readonly FilaDeReporte[];
  totales: Readonly<Record<string, number>>;
  encabezado: EncabezadoDeExportacion;
};

export async function exportarReporte(
  entrada: ExportacionDeReporte,
  ctx: ContextoDeServicio,
): Promise<ReporteExportado> {
  exigirPermiso(ctx.usuario, PERMISO_DE_REPORTES);
  const reporte = buscarReporte(entrada.reporte);
  if (!reporte) throw new ErrorNoEncontrado(`No existe el reporte «${entrada.reporte}»`);
  const parametros = leerParametrosDeReporte(entrada.parametros, reporte);
  if (periodoInvertido(parametros.filtros)) {
    throw new ErrorDeNegocio(
      'La fecha «Desde» es posterior a la fecha «Hasta». Corrija el período para exportar el reporte.',
    );
  }

  const { formato } = entrada;
  const maximo = MAXIMO_DE_FILAS[formato];
  // Todas las páginas, hasta el máximo: con más filas, no se arma el archivo.
  const resultado = await reporte.ejecutar(
    await entradaDelReporte(ctx.usuario, reporte, parametros, ['reportes.exportar']),
    { clave: parametros.orden, direccion: parametros.direccion },
    { saltar: 0, tomar: maximo },
  );
  if (resultado.total > maximo) throw new ErrorDeNegocio(mensajeDeTamano(formato, resultado.total));

  const filtros = await describirParametrosDeReporte(ctx.usuario, reporte, parametros);
  const filas = resultado.filas.length;
  const nombre = `${reporte.titulo.charAt(0).toLowerCase()}${reporte.titulo.slice(1)}`;
  ctx.anotarEvento({
    descripcion: `Exportó el ${nombre} a ${NOMBRES_DE_FORMATO[formato]}: ${formatearEntero(filas)} ${filas === 1 ? 'fila' : 'filas'}`,
    datosDespues: {
      formato: NOMBRES_DE_FORMATO[formato],
      filas,
      filtros: filtros.join('; ') || 'Sin filtros',
    },
  });
  return {
    formato,
    clave: reporte.clave,
    titulo: reporte.titulo,
    columnas: reporte.columnas,
    filas: resultado.filas,
    totales: resultado.totales,
    encabezado: { filtros, emitidoEn: new Date(), emitidoPor: ctx.usuario.nombre },
  };
}

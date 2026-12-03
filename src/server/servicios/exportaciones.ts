import { describirFiltrosDeAccesos, describirFiltrosDeLaBitacora } from '@/lib/auditoria';
import { formatearEntero } from '@/lib/formato';
import type { ContextoDeServicio } from '@/server/acciones/cliente';
import {
  COLUMNAS_DE_LA_FILA,
  COLUMNAS_DEL_ACCESO,
  condicionDeAccesos,
  condicionDeLaBitacora,
  ordenDeLaBitacora,
  type ParametrosDeAccesos,
  type ParametrosDeLaBitacora,
} from '@/server/consultas/auditoria';
import { ErrorDeNegocio } from '@/server/errores';
import { exigirPermiso } from '@/server/permisos/verificar';

/**
 * Exportaciones de la auditoría (B.3, B.4; RN-127 y RN-128). El servicio lee las filas que muestran
 * los filtros de la pantalla, dentro de la transacción de la acción, y anota el evento `EXPORTAR`:
 * si la lectura falla, no queda constancia de una exportación que no ocurrió. La ruta de
 * src/app/api/exportaciones/ arma el archivo con lo que devuelve.
 */

/** Filas que admite un archivo exportado (supuesto: docs/06-modulos-y-pantallas.md, «Auditoría»). */
export const MAXIMO_DE_FILAS_EXPORTADAS = 30_000;

/** «1 evento», «2.500 eventos». */
function cantidad(numero: number, singular: string, plural: string): string {
  return `${formatearEntero(numero)} ${numero === 1 ? singular : plural}`;
}

function mensajeDeTamano(total: number): string {
  return `La exportación admite hasta ${formatearEntero(MAXIMO_DE_FILAS_EXPORTADAS)} filas y los filtros dan ${formatearEntero(total)}. Acote las fechas u otro filtro.`;
}

function exigirTamano(total: number): void {
  if (total > MAXIMO_DE_FILAS_EXPORTADAS) throw new ErrorDeNegocio(mensajeDeTamano(total));
}

/**
 * Por qué no se puede exportar un listado de `total` filas, o null si se puede. La pantalla lo
 * muestra junto al botón «Exportar a Excel», que queda desactivado.
 */
export function motivoParaNoExportar(total: number): string | null {
  if (total === 0) return 'No hay filas que exportar con estos filtros.';
  return total > MAXIMO_DE_FILAS_EXPORTADAS ? mensajeDeTamano(total) : null;
}

/** Datos comunes de un archivo exportado: quién lo pidió, cuándo y con qué filtros. */
export type EncabezadoDeExportacion = { filtros: string[]; emitidoEn: Date; emitidoPor: string };

export async function exportarBitacora(
  parametros: ParametrosDeLaBitacora,
  ctx: ContextoDeServicio,
) {
  exigirPermiso(ctx.usuario, 'auditoria.ver_bitacora');
  const where = condicionDeLaBitacora(parametros);
  const total = await ctx.tx.eventoAuditoria.count({ where });
  exigirTamano(total);
  // El tope cubre los eventos que se registren entre el conteo y la lectura.
  const filas = await ctx.tx.eventoAuditoria.findMany({
    where,
    orderBy: ordenDeLaBitacora('desc'),
    take: MAXIMO_DE_FILAS_EXPORTADAS,
    select: { ...COLUMNAS_DE_LA_FILA, agenteUsuario: true, datosAntes: true, datosDespues: true },
  });

  const filtros = describirFiltrosDeLaBitacora(parametros);
  ctx.anotarEvento({
    descripcion: `Exportó la bitácora de auditoría a Excel: ${cantidad(filas.length, 'evento', 'eventos')}`,
    datosDespues: {
      formato: 'Excel',
      filas: filas.length,
      filtros: filtros.join('; ') || 'Sin filtros',
    },
  });
  const encabezado: EncabezadoDeExportacion = {
    filtros,
    emitidoEn: new Date(),
    emitidoPor: ctx.usuario.nombre,
  };
  return { encabezado, filas };
}

export async function exportarAccesos(parametros: ParametrosDeAccesos, ctx: ContextoDeServicio) {
  exigirPermiso(ctx.usuario, 'auditoria.ver_accesos');
  const where = condicionDeAccesos(parametros);
  const total = await ctx.tx.registroAcceso.count({ where });
  exigirTamano(total);
  const filas = await ctx.tx.registroAcceso.findMany({
    where,
    orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
    take: MAXIMO_DE_FILAS_EXPORTADAS,
    select: COLUMNAS_DEL_ACCESO,
  });

  const filtros = describirFiltrosDeAccesos(parametros);
  ctx.anotarEvento({
    descripcion: `Exportó el registro de accesos a Excel: ${cantidad(filas.length, 'acceso', 'accesos')}`,
    datosDespues: {
      formato: 'Excel',
      filas: filas.length,
      filtros: filtros.join('; ') || 'Sin filtros',
    },
  });
  const encabezado: EncabezadoDeExportacion = {
    filtros,
    emitidoEn: new Date(),
    emitidoPor: ctx.usuario.nombre,
  };
  return { encabezado, filas };
}

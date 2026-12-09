import type { Prisma } from '@/generated/prisma/client';
import { describirFiltrosDeAccesos, describirFiltrosDeLaBitacora } from '@/lib/auditoria';
import { etiquetaDeOrigen, etiquetaDeProveedor } from '@/lib/catalogos-de-adquisicion';
import { formatearEntero } from '@/lib/formato';
import { REGIONES } from '@/lib/regiones';
import { saldoDisponible } from '@/lib/saldos';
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
import {
  condicionDeTarjetas,
  describirFiltrosDeTarjetas,
  ordenDeTarjetas,
  type ParametrosDeTarjetas,
} from '@/server/consultas/listado-de-tarjetas';
import { tarjetasVisibles } from '@/server/consultas/visibilidad-de-tarjetas';
import { ErrorDeNegocio } from '@/server/errores';
import { exigirPermiso } from '@/server/permisos/verificar';

import { etiquetasDeEstados } from './estados-de-tarjeta';

/**
 * Exportaciones de la auditoría (B.3, B.4) y del listado de tarjetas (C.8; RN-127 y RN-128). El
 * servicio lee las filas que muestran los filtros de la pantalla, dentro de la transacción de la
 * acción, y anota el evento `EXPORTAR`: si la lectura falla, no queda constancia de una exportación
 * que no ocurrió. La ruta de src/app/api/exportaciones/ arma el archivo con lo que devuelve.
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

/** Una tarjeta en el archivo exportado, con las mismas palabras que la pantalla. */
export type TarjetaExportada = {
  identificador: string;
  proveedor: string;
  origen: string;
  montoInicial: number;
  saldoDisponible: number;
  estado: string;
  subestado: string | null;
  unidad: string;
  /** Responsable de la asignación vigente (desde T3.2), o null si no está asignada. */
  responsable: string | null;
  region: string | null;
  imputacion: string;
  cuentaContable: string;
  fechaAdquisicion: Date;
  fechaVencimiento: Date | null;
};

/** Columnas propias de una tarjeta exportada. Sus relaciones se leen aparte. */
const COLUMNAS_DE_LA_TARJETA_EXPORTADA = {
  id: true,
  identificador: true,
  montoInicial: true,
  totalGastado: true,
  estado: true,
  fechaAdquisicion: true,
  fechaVencimiento: true,
  proveedorId: true,
  origenId: true,
  imputacionId: true,
  cuentaContableId: true,
  unidadCustodiaId: true,
  subestadoId: true,
} satisfies Prisma.TarjetaSelect;

/** Los valores distintos de una columna de ids, sin los vacíos. */
function distintos(ids: readonly (string | null)[]): string[] {
  return [...new Set(ids.filter((id): id is string => id !== null))];
}

/** Busca entre las filas leídas por su id. Una clave foránea siempre tiene su fila. */
function porId<T extends { id: string }>(filas: readonly T[]): (id: string) => T {
  const mapa = new Map(filas.map((fila) => [fila.id, fila]));
  return (id) => {
    const fila = mapa.get(id);
    if (!fila) throw new Error(`Falta el registro ${id}`);
    return fila;
  };
}

/**
 * Exporta el listado de tarjetas (C.8): exige además `tarjetas.ver`, y trae solo las tarjetas que el
 * usuario ve con ese permiso y con `reportes.exportar` a la vez (docs/03-roles-y-permisos.md, «Regla
 * central»), con los filtros y el orden de la pantalla. Dentro de la transacción, las relaciones se
 * leen aparte y una tras otra (docs/07-arquitectura-y-stack.md, trampas de Prisma 7).
 */
export async function exportarTarjetas(parametros: ParametrosDeTarjetas, ctx: ContextoDeServicio) {
  exigirPermiso(ctx.usuario, 'tarjetas.ver');
  const where: Prisma.TarjetaWhereInput = {
    AND: [
      condicionDeTarjetas(ctx.usuario, parametros),
      tarjetasVisibles(ctx.usuario, 'reportes.exportar'),
    ],
  };
  const total = await ctx.tx.tarjeta.count({ where });
  exigirTamano(total);
  const tarjetas = await ctx.tx.tarjeta.findMany({
    where,
    orderBy: ordenDeTarjetas(parametros.orden, parametros.direccion),
    take: MAXIMO_DE_FILAS_EXPORTADAS,
    select: COLUMNAS_DE_LA_TARJETA_EXPORTADA,
  });
  const proveedor = porId(
    await ctx.tx.proveedor.findMany({
      where: { id: { in: distintos(tarjetas.map((tarjeta) => tarjeta.proveedorId)) } },
      select: { id: true, rut: true, razonSocial: true, nombreFantasia: true },
    }),
  );
  const origen = porId(
    await ctx.tx.origenAdquisicion.findMany({
      where: { id: { in: distintos(tarjetas.map((tarjeta) => tarjeta.origenId)) } },
      select: { id: true, tipo: true, numero: true },
    }),
  );
  const imputacion = porId(
    await ctx.tx.imputacionPresupuestaria.findMany({
      where: { id: { in: distintos(tarjetas.map((tarjeta) => tarjeta.imputacionId)) } },
      select: { id: true, codigo: true },
    }),
  );
  const cuenta = porId(
    await ctx.tx.cuentaContable.findMany({
      where: { id: { in: distintos(tarjetas.map((tarjeta) => tarjeta.cuentaContableId)) } },
      select: { id: true, codigo: true },
    }),
  );
  const unidad = porId(
    await ctx.tx.unidadOrganizacional.findMany({
      where: { id: { in: distintos(tarjetas.map((tarjeta) => tarjeta.unidadCustodiaId)) } },
      select: { id: true, codigo: true, nombre: true, regionCodigo: true },
    }),
  );
  const subestado = porId(
    await ctx.tx.itemCatalogo.findMany({
      where: { id: { in: distintos(tarjetas.map((tarjeta) => tarjeta.subestadoId)) } },
      select: { id: true, nombre: true },
    }),
  );
  // El responsable de la asignación vigente: una relación por nivel, sin lecturas en paralelo.
  const responsables = new Map(
    (
      await ctx.tx.asignacionTarjeta.findMany({
        where: { activa: true, tarjeta: where },
        select: {
          tarjetaId: true,
          asignacion: { select: { responsable: { select: { name: true } } } },
        },
      })
    ).map((fila) => [fila.tarjetaId, fila.asignacion.responsable.name]),
  );
  const etiquetas = await etiquetasDeEstados(ctx.tx);
  const etiquetaDelEstado = (codigo: string) => etiquetas.get(codigo) ?? codigo;
  const filas: TarjetaExportada[] = tarjetas.map((tarjeta) => {
    const custodia = unidad(tarjeta.unidadCustodiaId);
    return {
      identificador: tarjeta.identificador,
      proveedor: etiquetaDeProveedor(proveedor(tarjeta.proveedorId)),
      origen: etiquetaDeOrigen(origen(tarjeta.origenId)),
      montoInicial: tarjeta.montoInicial,
      // RN-69: desde T4.4 descuenta los gastos; lo transferido y lo reintegrado llegan con la fase 6.
      saldoDisponible: saldoDisponible(tarjeta),
      estado: etiquetaDelEstado(tarjeta.estado),
      subestado: tarjeta.subestadoId ? subestado(tarjeta.subestadoId).nombre : null,
      unidad: `${custodia.codigo} · ${custodia.nombre}`,
      responsable: responsables.get(tarjeta.id) ?? null,
      region: REGIONES.find((region) => region.codigo === custodia.regionCodigo)?.nombre ?? null,
      imputacion: imputacion(tarjeta.imputacionId).codigo,
      cuentaContable: cuenta(tarjeta.cuentaContableId).codigo,
      fechaAdquisicion: tarjeta.fechaAdquisicion,
      fechaVencimiento: tarjeta.fechaVencimiento,
    };
  });

  const filtros = await describirFiltrosDeTarjetas(
    ctx.usuario,
    parametros,
    ctx.tx,
    etiquetaDelEstado,
  );
  ctx.anotarEvento({
    descripcion: `Exportó el listado de tarjetas a Excel: ${cantidad(filas.length, 'tarjeta', 'tarjetas')}`,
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

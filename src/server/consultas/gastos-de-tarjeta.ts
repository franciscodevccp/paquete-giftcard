import type { EstadoGasto, Prisma } from '@/generated/prisma/client';
import type { ConfiguracionDeListado, ParametrosDeListado } from '@/lib/listados';
import type { TipoDeDocumento } from '@/lib/rendiciones';
import { ESTADOS_DE_GASTO } from '@/server/configuracion/estados';
import { db } from '@/server/db';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { exigirPermiso, unidadesEnAlcance } from '@/server/permisos/verificar';

import { etiquetasDeEstados, type EtiquetaDeEstado } from './estados';
import { tarjetasVisibles } from './visibilidad-de-tarjetas';

/**
 * Gastos de una tarjeta (E.7; T4.5): el historial completo de sus gastos, de todas sus rendiciones,
 * con su estado y la rendición a la que pertenecen, para la pestaña «Gastos» de la ficha. Un gasto
 * es de la unidad de su rendición (docs/03): se ven los de las rendiciones del alcance de
 * `rendiciones.ver`, en una tarjeta que el usuario ve.
 */

const PERMISO_PARA_VER: ClaveDePermiso = 'rendiciones.ver';

export const LISTADO_DE_GASTOS_DE_LA_TARJETA = {
  ordenes: ['fecha', 'monto'],
  ordenPorDefecto: 'fecha',
  direccionPorDefecto: 'desc',
  filtros: { estado: ESTADOS_DE_GASTO },
} as const satisfies ConfiguracionDeListado<string, string>;

export type OrdenDeGastosDeLaTarjeta = (typeof LISTADO_DE_GASTOS_DE_LA_TARJETA.ordenes)[number];
export type ParametrosDeGastosDeLaTarjeta = ParametrosDeListado<OrdenDeGastosDeLaTarjeta, string>;

export type GastoDeLaTarjeta = {
  id: string;
  fechaUtilizacion: Date;
  descripcion: string;
  categoria: string;
  monto: number;
  tipoDocumento: TipoDeDocumento;
  numeroDocumento: string | null;
  estado: EtiquetaDeEstado;
  /** El motivo con que se quitó o se anuló con su rendición (RN-40), o null si no está anulado. */
  motivoDeAnulacion: string | null;
  rendicion: { id: string; folio: string; estado: EtiquetaDeEstado };
};

const ESTADO_DESCONOCIDO: EtiquetaDeEstado = { etiqueta: '', tono: 'neutro' };

function etiquetaDe(etiquetas: Map<string, EtiquetaDeEstado>, codigo: string): EtiquetaDeEstado {
  return etiquetas.get(codigo) ?? { ...ESTADO_DESCONOCIDO, etiqueta: codigo };
}

function ordenDeGastos(
  orden: OrdenDeGastosDeLaTarjeta,
  direccion: 'asc' | 'desc',
): Prisma.GastoOrderByWithRelationInput[] {
  if (orden === 'monto') return [{ monto: direccion }, { creadoEn: direccion }, { id: direccion }];
  return [{ fechaUtilizacion: direccion }, { creadoEn: direccion }, { id: direccion }];
}

/** Las opciones del filtro «Estado», con las etiquetas vigentes de los estados del gasto. */
export async function opcionesDeGastosDeLaTarjeta(
  usuario: ContextoDeUsuario,
): Promise<{ estados: { valor: string; etiqueta: string }[] }> {
  const etiquetas = await etiquetasDeEstados(usuario, PERMISO_PARA_VER, 'GASTO');
  return {
    estados: ESTADOS_DE_GASTO.map((codigo) => ({
      valor: codigo,
      etiqueta: etiquetaDe(etiquetas, codigo).etiqueta,
    })),
  };
}

/**
 * Los gastos de la tarjeta, de a una página, con la búsqueda (descripción, número de documento o
 * folio de la rendición), el filtro por estado y el orden pedidos. `vigentes` cuenta y suma, en todas
 * las páginas, los gastos que cuentan (todos menos los anulados, RN-40), para la fila «Total».
 */
export async function listarGastosDeLaTarjeta(
  usuario: ContextoDeUsuario,
  tarjetaId: string,
  parametros: ParametrosDeGastosDeLaTarjeta,
): Promise<{
  filas: GastoDeLaTarjeta[];
  total: number;
  vigentes: { cantidad: number; monto: number };
}> {
  exigirPermiso(usuario, PERMISO_PARA_VER);
  const texto = parametros.busqueda.trim();
  const estado = parametros.filtros.estado as EstadoGasto | undefined;
  const where: Prisma.GastoWhereInput = {
    AND: [
      { tarjetaId },
      { tarjeta: tarjetasVisibles(usuario, 'tarjetas.ver') },
      { rendicion: { unidad: unidadesEnAlcance(usuario, PERMISO_PARA_VER) } },
      texto
        ? {
            OR: [
              { descripcion: { contains: texto, mode: 'insensitive' } },
              { numeroDocumento: { contains: texto, mode: 'insensitive' } },
              {
                rendicion: { folio: { contains: texto.replace(/\s+/g, ''), mode: 'insensitive' } },
              },
            ],
          }
        : {},
      estado ? { estado } : {},
    ],
  };
  const [total, gastos, vigentes, etiquetasDeGasto, etiquetasDeRendicion] = await Promise.all([
    db.gasto.count({ where }),
    db.gasto.findMany({
      where,
      orderBy: ordenDeGastos(parametros.orden, parametros.direccion),
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: {
        id: true,
        fechaUtilizacion: true,
        descripcion: true,
        monto: true,
        tipoDocumento: true,
        numeroDocumento: true,
        estado: true,
        motivoAnulacion: true,
        categoria: { select: { nombre: true } },
        rendicion: { select: { id: true, folio: true, estado: true } },
      },
    }),
    db.gasto.aggregate({
      where: { AND: [where, { estado: { not: 'ANULADO' } }] },
      _sum: { monto: true },
      _count: { _all: true },
    }),
    etiquetasDeEstados(usuario, PERMISO_PARA_VER, 'GASTO'),
    etiquetasDeEstados(usuario, PERMISO_PARA_VER, 'RENDICION'),
  ]);
  return {
    total,
    vigentes: { cantidad: vigentes._count._all, monto: vigentes._sum.monto ?? 0 },
    filas: gastos.map((gasto) => ({
      id: gasto.id,
      fechaUtilizacion: gasto.fechaUtilizacion,
      descripcion: gasto.descripcion,
      categoria: gasto.categoria.nombre,
      monto: gasto.monto,
      tipoDocumento: gasto.tipoDocumento,
      numeroDocumento: gasto.numeroDocumento,
      estado: etiquetaDe(etiquetasDeGasto, gasto.estado),
      motivoDeAnulacion: gasto.estado === 'ANULADO' ? gasto.motivoAnulacion : null,
      rendicion: {
        id: gasto.rendicion.id,
        folio: gasto.rendicion.folio,
        estado: etiquetaDe(etiquetasDeRendicion, gasto.rendicion.estado),
      },
    })),
  };
}

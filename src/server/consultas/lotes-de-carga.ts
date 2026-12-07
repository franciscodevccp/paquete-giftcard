import type { Prisma } from '@/generated/prisma/client';
import type { ESTADOS_DE_LOTE } from '@/lib/carga-de-tarjetas';
import type { ConfiguracionDeListado, ParametrosDeListado } from '@/lib/listados';
import { db } from '@/server/db';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { estaEnAlcance, unidadesEnAlcance } from '@/server/permisos/verificar';

/**
 * Lotes de carga masiva de tarjetas (C.2, L.5; RN-24). Se ven con `tarjetas.cargar_masivo` sobre la
 * unidad del lote, la común más baja de sus tarjetas (docs/03-roles-y-permisos.md, «Lote de carga
 * masiva»). El filtro de alcance va dentro de la consulta.
 */

const PERMISO: ClaveDePermiso = 'tarjetas.cargar_masivo';

/** Anular un lote anula sus tarjetas por la máquina de estados, que exige este permiso en cada una. */
const PERMISO_PARA_ANULAR_TARJETAS: ClaveDePermiso = 'tarjetas.cambiar_estado';

export const LISTADO_DE_LOTES = {
  ordenes: ['fecha', 'tarjetas'],
  ordenPorDefecto: 'fecha',
  direccionPorDefecto: 'desc',
  filtros: { estado: ['confirmados', 'anulados'] },
} as const satisfies ConfiguracionDeListado<string, string>;

export type OrdenDeLotes = (typeof LISTADO_DE_LOTES.ordenes)[number];
export type FiltroDeLotes = keyof typeof LISTADO_DE_LOTES.filtros;

export type FilaDeLote = {
  id: string;
  version: number;
  fecha: Date;
  archivo: string;
  unidad: string;
  tarjetas: number;
  cargadoPor: string;
  estado: keyof typeof ESTADOS_DE_LOTE;
  /** Motivo, detalle, fecha y autor de la anulación, si el lote está anulado. */
  anulacion: { motivo: string; detalle: string | null; fecha: Date; por: string } | null;
  /**
   * Se ofrece «Anular lote»: está confirmado y el usuario cambia el estado de las tarjetas en su
   * unidad. El servidor lo vuelve a comprobar todo al anularlo.
   */
  puedeAnular: boolean;
};

const ORDEN: Record<OrdenDeLotes, 'creadoEn' | 'totalFilas'> = {
  fecha: 'creadoEn',
  tarjetas: 'totalFilas',
};

const contiene = (texto: string) => ({ contains: texto, mode: 'insensitive' as const });

/** Lotes de carga de tarjetas a su alcance, del más reciente al más antiguo. */
export async function listarLotesDeCarga(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeListado<OrdenDeLotes, FiltroDeLotes>,
): Promise<{ filas: FilaDeLote[]; total: number }> {
  const { busqueda, filtros } = parametros;
  const where: Prisma.LoteCargaWhereInput = {
    AND: [
      { tipo: 'TARJETAS', unidad: unidadesEnAlcance(usuario, PERMISO) },
      busqueda ? { documentos: { some: { nombreOriginal: contiene(busqueda) } } } : {},
      filtros.estado ? { estado: filtros.estado === 'anulados' ? 'ANULADO' : 'CONFIRMADO' } : {},
    ],
  };
  const [total, lotes] = await Promise.all([
    db.loteCarga.count({ where }),
    db.loteCarga.findMany({
      where,
      orderBy: [{ [ORDEN[parametros.orden]]: parametros.direccion }, { id: 'desc' }],
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: {
        id: true,
        version: true,
        creadoEn: true,
        totalFilas: true,
        estado: true,
        detalleAnulacion: true,
        anuladoEn: true,
        unidad: { select: { codigo: true, nombre: true, ruta: true } },
        creadoPor: { select: { name: true } },
        anuladoPor: { select: { name: true } },
        motivoAnulacion: { select: { nombre: true } },
        documentos: { select: { nombreOriginal: true }, orderBy: { subidoEn: 'asc' }, take: 1 },
      },
    }),
  ]);
  return {
    total,
    filas: lotes.map((lote) => ({
      id: lote.id,
      version: lote.version,
      fecha: lote.creadoEn,
      archivo: lote.documentos[0]?.nombreOriginal ?? 'Sin archivo',
      unidad: `${lote.unidad.codigo} · ${lote.unidad.nombre}`,
      tarjetas: lote.totalFilas,
      cargadoPor: lote.creadoPor?.name ?? '—',
      estado: lote.estado,
      anulacion:
        lote.estado === 'ANULADO' && lote.anuladoEn
          ? {
              motivo: lote.motivoAnulacion?.nombre ?? '',
              detalle: lote.detalleAnulacion,
              fecha: lote.anuladoEn,
              por: lote.anuladoPor?.name ?? '—',
            }
          : null,
      puedeAnular:
        lote.estado === 'CONFIRMADO' &&
        estaEnAlcance(usuario, PERMISO_PARA_ANULAR_TARJETAS, lote.unidad.ruta),
    })),
  };
}

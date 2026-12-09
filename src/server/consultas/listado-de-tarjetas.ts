import type { EstadoTarjeta, Prisma } from '@/generated/prisma/client';
import { etiquetaDeProveedor } from '@/lib/catalogos-de-adquisicion';
import { formatearFechaCalendario } from '@/lib/formato';
import type { ConfiguracionDeListado, ParametrosDeListado } from '@/lib/listados';
import { REGIONES } from '@/lib/regiones';
import { saldoDisponible } from '@/lib/saldos';
import { aFechaSinHora, normalizarIdentificador } from '@/lib/tarjetas';
import { ESTADOS_DE_TARJETA } from '@/server/configuracion/estados';
import { db } from '@/server/db';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { exigirPermiso, unidadesEnAlcance } from '@/server/permisos/verificar';

import { estadosDeTarjetaParaElegir, etiquetasDeEstados, type EtiquetaDeEstado } from './estados';
import { tarjetasVisibles } from './visibilidad-de-tarjetas';

/**
 * Listado de tarjetas (C.8, J.10; docs/06-modulos-y-pantallas.md, `/tarjetas`): las tarjetas que
 * custodian, o custodiaron antes (desde T3.1), las unidades del alcance de `tarjetas.ver`, con
 * búsqueda por identificador, filtros, orden y paginación en el servidor. El filtro de alcance va
 * dentro de la consulta, y la exportación a Excel usa la misma condición.
 */

const PERMISO: ClaveDePermiso = 'tarjetas.ver';

export const LISTADO_DE_TARJETAS = {
  ordenes: ['identificador', 'monto', 'adquisicion', 'vencimiento'],
  ordenPorDefecto: 'identificador',
  filtros: {
    estado: ESTADOS_DE_TARJETA,
    proveedor: 'identificador',
    /** Número del origen de la adquisición: orden de compra, convenio o proyecto. */
    origen: 'texto',
    region: REGIONES.map((region) => region.codigo),
    unidad: 'identificador',
    /** Fecha de adquisición, desde y hasta. */
    desde: 'dia',
    hasta: 'dia',
    /** Lote de la carga masiva: llega desde «Ver tarjetas» de un lote. */
    lote: 'identificador',
  },
} as const satisfies ConfiguracionDeListado<string, string>;

export type OrdenDeTarjetas = (typeof LISTADO_DE_TARJETAS.ordenes)[number];
export type FiltroDeTarjetas = keyof typeof LISTADO_DE_TARJETAS.filtros;
/** La búsqueda (`q`) es por identificador, sin distinguir mayúsculas ni espacios. */
export type ParametrosDeTarjetas = ParametrosDeListado<OrdenDeTarjetas, FiltroDeTarjetas>;

/**
 * Condición del listado: el alcance del usuario y los filtros de la pantalla. La usa también la
 * exportación, para que el archivo traiga lo mismo que la pantalla.
 */
export function condicionDeTarjetas(
  usuario: ContextoDeUsuario,
  parametros: Pick<ParametrosDeTarjetas, 'busqueda' | 'filtros'>,
): Prisma.TarjetaWhereInput {
  const { busqueda, filtros } = parametros;
  // El identificador y el número de origen se guardan sin espacios y en mayúsculas (RN-14).
  const identificador = normalizarIdentificador(busqueda);
  const origen = filtros.origen ? normalizarIdentificador(filtros.origen) : '';
  return {
    AND: [
      tarjetasVisibles(usuario, PERMISO),
      identificador ? { identificador: { contains: identificador } } : {},
      filtros.estado ? { estado: filtros.estado as EstadoTarjeta } : {},
      filtros.proveedor ? { proveedorId: filtros.proveedor } : {},
      origen ? { origen: { numero: { contains: origen, mode: 'insensitive' } } } : {},
      filtros.region ? { unidadCustodia: { regionCodigo: filtros.region } } : {},
      filtros.unidad ? { unidadCustodiaId: filtros.unidad } : {},
      filtros.desde || filtros.hasta
        ? {
            fechaAdquisicion: {
              ...(filtros.desde ? { gte: aFechaSinHora(filtros.desde) } : {}),
              ...(filtros.hasta ? { lte: aFechaSinHora(filtros.hasta) } : {}),
            },
          }
        : {},
      filtros.lote ? { loteCargaId: filtros.lote } : {},
    ],
  };
}

/** Orden del listado. El identificador desempata: es único. */
export function ordenDeTarjetas(
  orden: OrdenDeTarjetas,
  direccion: 'asc' | 'desc',
): Prisma.TarjetaOrderByWithRelationInput[] {
  const desempate = { identificador: 'asc' } as const;
  switch (orden) {
    case 'identificador':
      return [{ identificador: direccion }];
    case 'monto':
      return [{ montoInicial: direccion }, desempate];
    case 'adquisicion':
      return [{ fechaAdquisicion: direccion }, desempate];
    case 'vencimiento':
      // Las tarjetas sin vencimiento van al final, en los dos sentidos.
      return [{ fechaVencimiento: { sort: direccion, nulls: 'last' } }, desempate];
  }
}

export type FilaDeTarjeta = {
  id: string;
  identificador: string;
  proveedor: string;
  /** Monto asignado (C.5). */
  montoInicial: number;
  /**
   * Saldo disponible (RN-69): el monto asignado menos lo transferido, lo gastado y lo reintegrado.
   * Desde T4.4 descuenta los gastos vigentes; lo transferido y lo reintegrado llegan con la fase 6.
   */
  saldoDisponible: number;
  estado: { codigo: string } & EtiquetaDeEstado;
  subestado: string | null;
  unidad: string;
  /** Responsable de la asignación vigente (D.2; desde T3.2), o null si no está asignada. */
  responsable: string | null;
  fechaAdquisicion: Date;
  fechaVencimiento: Date | null;
};

/** Columnas de una tarjeta en el listado. */
const COLUMNAS_DE_LA_TARJETA = {
  id: true,
  identificador: true,
  montoInicial: true,
  totalGastado: true,
  fechaAdquisicion: true,
  fechaVencimiento: true,
  estado: true,
  subestado: { select: { nombre: true } },
  proveedor: { select: { rut: true, razonSocial: true, nombreFantasia: true } },
  unidadCustodia: { select: { codigo: true, nombre: true } },
  // Una tarjeta tiene a lo más una asignación vigente (índice único de asignacion_tarjeta).
  asignaciones: {
    where: { activa: true },
    take: 1,
    select: { asignacion: { select: { responsable: { select: { name: true } } } } },
  },
} satisfies Prisma.TarjetaSelect;

type TarjetaLeida = Prisma.TarjetaGetPayload<{ select: typeof COLUMNAS_DE_LA_TARJETA }>;

/** Fila del listado de una tarjeta leída, con la etiqueta vigente de su estado. */
function aFilaDeTarjeta(
  tarjeta: TarjetaLeida,
  etiquetas: Map<string, EtiquetaDeEstado>,
): FilaDeTarjeta {
  return {
    id: tarjeta.id,
    identificador: tarjeta.identificador,
    proveedor: tarjeta.proveedor.nombreFantasia || tarjeta.proveedor.razonSocial,
    montoInicial: tarjeta.montoInicial,
    saldoDisponible: saldoDisponible(tarjeta),
    estado: {
      codigo: tarjeta.estado,
      ...(etiquetas.get(tarjeta.estado) ?? { etiqueta: tarjeta.estado, tono: 'neutro' }),
    },
    subestado: tarjeta.subestado?.nombre ?? null,
    unidad: `${tarjeta.unidadCustodia.codigo} · ${tarjeta.unidadCustodia.nombre}`,
    responsable: tarjeta.asignaciones[0]?.asignacion.responsable.name ?? null,
    fechaAdquisicion: tarjeta.fechaAdquisicion,
    fechaVencimiento: tarjeta.fechaVencimiento,
  };
}

/** Tarjetas del alcance del usuario, con los filtros y el orden pedidos, de a una página. */
export async function listarTarjetas(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeTarjetas,
): Promise<{ filas: FilaDeTarjeta[]; total: number }> {
  exigirPermiso(usuario, PERMISO);
  const where = condicionDeTarjetas(usuario, parametros);
  const [total, tarjetas, etiquetas] = await Promise.all([
    db.tarjeta.count({ where }),
    db.tarjeta.findMany({
      where,
      orderBy: ordenDeTarjetas(parametros.orden, parametros.direccion),
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: COLUMNAS_DE_LA_TARJETA,
    }),
    etiquetasDeEstados(usuario, PERMISO, 'TARJETA'),
  ]);
  return { total, filas: tarjetas.map((tarjeta) => aFilaDeTarjeta(tarjeta, etiquetas)) };
}

type Opcion = { valor: string; etiqueta: string };

export type OpcionesDelListado = {
  estados: Opcion[];
  proveedores: Opcion[];
  regiones: Opcion[];
  unidades: Opcion[];
};

/**
 * Opciones de los filtros: los estados con su etiqueta vigente; los proveedores, que valen para
 * toda la institución, también los desactivados; y las regiones y unidades del alcance del usuario.
 */
export async function opcionesDelListadoDeTarjetas(
  usuario: ContextoDeUsuario,
): Promise<OpcionesDelListado> {
  exigirPermiso(usuario, PERMISO);
  const alcance = unidadesEnAlcance(usuario, PERMISO);
  const [estados, proveedores, unidades] = await Promise.all([
    estadosDeTarjetaParaElegir(usuario, PERMISO),
    db.proveedor.findMany({
      select: { id: true, rut: true, razonSocial: true, nombreFantasia: true },
    }),
    db.unidadOrganizacional.findMany({
      where: alcance,
      orderBy: { codigo: 'asc' },
      select: { id: true, codigo: true, nombre: true, regionCodigo: true },
    }),
  ]);
  const regionesDelAlcance = new Set(unidades.map((unidad) => unidad.regionCodigo));
  return {
    estados,
    proveedores: proveedores
      .map((proveedor) => ({ valor: proveedor.id, etiqueta: etiquetaDeProveedor(proveedor) }))
      .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, 'es')),
    regiones: REGIONES.filter((region) => regionesDelAlcance.has(region.codigo)).map((region) => ({
      valor: region.codigo,
      etiqueta: region.nombre,
    })),
    unidades: unidades.map((unidad) => ({
      valor: unidad.id,
      etiqueta: `${unidad.codigo} · ${unidad.nombre}`,
    })),
  };
}

/**
 * Nombre del lote por el que se filtra, para mostrarlo sobre el listado: su archivo y su fecha. Null
 * si no existe o el usuario no ve su unidad.
 */
export async function loteDelFiltro(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<{ archivo: string; fecha: Date } | null> {
  const lote = await db.loteCarga.findFirst({
    where: { id, unidad: unidadesEnAlcance(usuario, PERMISO) },
    select: {
      creadoEn: true,
      documentos: { select: { nombreOriginal: true }, orderBy: { subidoEn: 'asc' }, take: 1 },
    },
  });
  if (!lote) return null;
  return { archivo: lote.documentos[0]?.nombreOriginal ?? 'Sin archivo', fecha: lote.creadoEn };
}

/**
 * Lo que dice cada filtro aplicado, para el encabezado del archivo exportado (RN-127). Una unidad o
 * un lote fuera del alcance del usuario no se nombra: queda «no encontrada».
 */
export async function describirFiltrosDeTarjetas(
  usuario: ContextoDeUsuario,
  parametros: Pick<ParametrosDeTarjetas, 'busqueda' | 'filtros'>,
  leer: Pick<Prisma.TransactionClient, 'proveedor' | 'unidadOrganizacional' | 'loteCarga'>,
  etiquetaDelEstado: (codigo: string) => string,
): Promise<string[]> {
  const { busqueda, filtros } = parametros;
  const alcance = unidadesEnAlcance(usuario, PERMISO);
  const descripcion: string[] = [];
  if (busqueda) descripcion.push(`Identificador: ${busqueda}`);
  if (filtros.estado) {
    descripcion.push(`Estado: ${etiquetaDelEstado(filtros.estado)}`);
  }
  if (filtros.proveedor) {
    const proveedor = await leer.proveedor.findUnique({
      where: { id: filtros.proveedor },
      select: { rut: true, razonSocial: true, nombreFantasia: true },
    });
    descripcion.push(`Proveedor: ${proveedor ? etiquetaDeProveedor(proveedor) : 'no encontrado'}`);
  }
  if (filtros.origen) descripcion.push(`Número de origen: ${filtros.origen}`);
  if (filtros.region) {
    const region = REGIONES.find((valor) => valor.codigo === filtros.region);
    descripcion.push(`Región: ${region?.nombre ?? filtros.region}`);
  }
  if (filtros.unidad) {
    const unidad = await leer.unidadOrganizacional.findFirst({
      where: { AND: [{ id: filtros.unidad }, alcance] },
      select: { codigo: true, nombre: true },
    });
    descripcion.push(
      `Unidad que custodia: ${unidad ? `${unidad.codigo} · ${unidad.nombre}` : 'no encontrada'}`,
    );
  }
  if (filtros.desde)
    descripcion.push(`Adquirida desde: ${formatearFechaCalendario(aFechaSinHora(filtros.desde))}`);
  if (filtros.hasta)
    descripcion.push(`Adquirida hasta: ${formatearFechaCalendario(aFechaSinHora(filtros.hasta))}`);
  if (filtros.lote) {
    const lote = await leer.loteCarga.findFirst({
      where: { id: filtros.lote, unidad: alcance },
      select: {
        documentos: { select: { nombreOriginal: true }, orderBy: { subidoEn: 'asc' }, take: 1 },
      },
    });
    descripcion.push(`Lote: ${lote?.documentos[0]?.nombreOriginal ?? 'no encontrado'}`);
  }
  return descripcion;
}

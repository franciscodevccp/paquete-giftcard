import { z } from 'zod';

import type { EstadoRendicion, EstadoTarjeta, Prisma } from '@/generated/prisma/client';
import { diaEnChileComoFecha } from '@/lib/fechas';
import type { ConfiguracionDeListado, ParametrosDeListado } from '@/lib/listados';
import {
  ESTADOS_ABIERTOS,
  ESTADOS_QUE_SE_RINDEN,
  impedimentoParaEnviar,
  TIPOS_DE_RENDICION,
  type LimitesDeLaFecha,
  type TipoDeDocumento,
} from '@/lib/rendiciones';
import { saldoDisponible } from '@/lib/saldos';
import { aTextoDeDia, normalizarIdentificador } from '@/lib/tarjetas';
import { ESTADOS_DE_RENDICION } from '@/server/configuracion/estados';
import { db } from '@/server/db';
import { leerParametros } from '@/server/parametros';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { estaEnAlcance, exigirPermiso, unidadesEnAlcance } from '@/server/permisos/verificar';

import { opcionesDeCatalogo, type OpcionDeCatalogo } from './catalogos';
import { documentosParaDescargar, type DocumentoParaDescargar } from './documentos';
import { etiquetasDeEstados, type EtiquetaDeEstado } from './estados';

/**
 * Consultas de la rendición de gastos (E.1 a E.3, E.8; supuestos de T4.2 y T4.4 en docs/03 y
 * docs/05). Una rendición se ve con `rendiciones.ver` sobre su unidad, la que custodiaba la tarjeta
 * al crearla; fuera del alcance, la consulta no la encuentra.
 */

const PERMISO_PARA_VER: ClaveDePermiso = 'rendiciones.ver';
const PERMISO_PARA_CREAR: ClaveDePermiso = 'rendiciones.crear';
const PERMISO_PARA_ANULAR: ClaveDePermiso = 'rendiciones.anular';
const PERMISO_PARA_ENVIAR: ClaveDePermiso = 'rendiciones.enviar';

type Opcion = { valor: string; etiqueta: string };

const nombreDe = (registro: { codigo: string; nombre: string }) =>
  `${registro.codigo} · ${registro.nombre}`;

const ESTADO_DESCONOCIDO: EtiquetaDeEstado = { etiqueta: '', tono: 'neutro' };

function etiquetaDe(etiquetas: Map<string, EtiquetaDeEstado>, codigo: string) {
  return etiquetas.get(codigo) ?? { ...ESTADO_DESCONOCIDO, etiqueta: codigo };
}

function esIdentificador(id: string): boolean {
  return z.uuid().safeParse(id).success;
}

/** Las rendiciones que el usuario ve: su unidad está en el alcance de `rendiciones.ver`. */
function rendicionesVisibles(usuario: ContextoDeUsuario): Prisma.RendicionWhereInput {
  return { unidad: unidadesEnAlcance(usuario, PERMISO_PARA_VER) };
}

/** Un gasto suma mientras no esté anulado (RN-40). */
const GASTO_VIGENTE: Prisma.GastoWhereInput = { estado: { not: 'ANULADO' } };

/** Cantidad de respaldos vigentes de cada gasto pedido (E.4). */
async function respaldosPorGasto(gastoIds: readonly string[]): Promise<Map<string, number>> {
  if (gastoIds.length === 0) return new Map();
  const filas = await db.documento.groupBy({
    by: ['gastoId'],
    where: { gastoId: { in: [...gastoIds] }, esVersionVigente: true, estado: 'VIGENTE' },
    _count: { _all: true },
  });
  return new Map(
    filas.flatMap((fila) => (fila.gastoId ? [[fila.gastoId, fila._count._all] as const] : [])),
  );
}

/** Suma y cantidad de los gastos vigentes de cada rendición pedida. */
async function totalesDeGastos(rendicionIds: readonly string[]) {
  if (rendicionIds.length === 0) return new Map<string, { monto: number; cantidad: number }>();
  const filas = await db.gasto.groupBy({
    by: ['rendicionId'],
    where: { rendicionId: { in: [...rendicionIds] }, ...GASTO_VIGENTE },
    _sum: { monto: true },
    _count: { _all: true },
  });
  return new Map(
    filas.map((fila) => [
      fila.rendicionId,
      { monto: fila._sum.monto ?? 0, cantidad: fila._count._all },
    ]),
  );
}

// Listado (`/rendiciones`)

export const LISTADO_DE_RENDICIONES = {
  ordenes: ['creacion', 'envio'],
  ordenPorDefecto: 'creacion',
  direccionPorDefecto: 'desc',
  filtros: {
    estado: ESTADOS_DE_RENDICION,
    /** «A mi cargo»: las rendiciones que rinde el usuario. */
    responsable: ['YO'],
  },
} as const satisfies ConfiguracionDeListado<string, string>;

/** Opciones del filtro «Responsable» del listado. */
export const OPCIONES_DE_RESPONSABLE: Opcion[] = [{ valor: 'YO', etiqueta: 'A mi cargo' }];

export type OrdenDeRendiciones = (typeof LISTADO_DE_RENDICIONES.ordenes)[number];
export type FiltroDeRendiciones = keyof typeof LISTADO_DE_RENDICIONES.filtros;
/** La búsqueda (`q`) es por folio o por identificador de la tarjeta, sin distinguir mayúsculas. */
export type ParametrosDeRendiciones = ParametrosDeListado<OrdenDeRendiciones, FiltroDeRendiciones>;

export type FilaDeRendicion = {
  id: string;
  folio: string;
  tarjeta: string;
  responsable: string;
  unidad: string;
  estado: EtiquetaDeEstado;
  /** El total que se envió; en borrador, la suma de sus gastos vigentes. */
  totalDeclarado: number;
  creadoEn: Date;
  /** Fecha de envío (T4.4), o null si no se ha enviado. */
  enviadaEn: Date | null;
  /** Nivel actual de la revisión, «1 · Revisión de la unidad», o null si no se ha enviado. */
  nivelActual: string | null;
};

function ordenDeRendiciones(
  orden: OrdenDeRendiciones,
  direccion: 'asc' | 'desc',
): Prisma.RendicionOrderByWithRelationInput[] {
  if (orden === 'envio') {
    return [{ enviadaEn: { sort: direccion, nulls: 'last' } }, { id: direccion }];
  }
  return [{ creadoEn: direccion }, { id: direccion }];
}

/** El nivel en que está cada rendición enviada pedida: «1 · Revisión de la unidad». */
async function nivelesActuales(
  rendiciones: readonly { id: string; nivelActual: number | null }[],
): Promise<Map<string, string>> {
  const enviadas = rendiciones.filter((rendicion) => rendicion.nivelActual !== null);
  if (enviadas.length === 0) return new Map();
  const niveles = await db.rendicionNivel.findMany({
    where: {
      OR: enviadas.map((rendicion) => ({
        rendicionId: rendicion.id,
        orden: rendicion.nivelActual ?? 0,
      })),
    },
    select: { rendicionId: true, orden: true, nombre: true },
  });
  return new Map(
    niveles.map((nivel) => [nivel.rendicionId, `${nivel.orden} · ${nivel.nombre}`] as const),
  );
}

/** Rendiciones del alcance del usuario, con los filtros y el orden pedidos, de a una página. */
export async function listarRendiciones(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeRendiciones,
): Promise<{ filas: FilaDeRendicion[]; total: number }> {
  exigirPermiso(usuario, PERMISO_PARA_VER);
  const { busqueda, filtros } = parametros;
  const texto = busqueda.replace(/\s+/g, '');
  const where: Prisma.RendicionWhereInput = {
    AND: [
      rendicionesVisibles(usuario),
      texto
        ? {
            OR: [
              { folio: { contains: texto, mode: 'insensitive' } },
              { tarjeta: { identificador: { contains: normalizarIdentificador(texto) } } },
            ],
          }
        : {},
      filtros.estado ? { estado: filtros.estado as EstadoRendicion } : {},
      filtros.responsable === 'YO' ? { responsableId: usuario.id } : {},
    ],
  };
  const [total, rendiciones, etiquetas] = await Promise.all([
    db.rendicion.count({ where }),
    db.rendicion.findMany({
      where,
      orderBy: ordenDeRendiciones(parametros.orden, parametros.direccion),
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: {
        id: true,
        folio: true,
        estado: true,
        creadoEn: true,
        enviadaEn: true,
        nivelActual: true,
        totalDeclarado: true,
        tarjeta: { select: { identificador: true } },
        responsable: { select: { name: true } },
        unidad: { select: { codigo: true, nombre: true } },
      },
    }),
    etiquetasDeEstados(usuario, PERMISO_PARA_VER, 'RENDICION'),
  ]);
  const totales = await totalesDeGastos(
    rendiciones.filter((rendicion) => rendicion.totalDeclarado === null).map(({ id }) => id),
  );
  const niveles = await nivelesActuales(rendiciones);
  return {
    total,
    filas: rendiciones.map((rendicion) => ({
      id: rendicion.id,
      folio: rendicion.folio,
      tarjeta: rendicion.tarjeta.identificador,
      responsable: rendicion.responsable.name,
      unidad: nombreDe(rendicion.unidad),
      estado: etiquetaDe(etiquetas, rendicion.estado),
      totalDeclarado: rendicion.totalDeclarado ?? totales.get(rendicion.id)?.monto ?? 0,
      creadoEn: rendicion.creadoEn,
      enviadaEn: rendicion.enviadaEn,
      nivelActual: niveles.get(rendicion.id) ?? null,
    })),
  };
}

/** Opciones del filtro de estado del listado, con sus etiquetas vigentes. */
export async function opcionesDelListadoDeRendiciones(
  usuario: ContextoDeUsuario,
): Promise<{ estados: Opcion[] }> {
  const etiquetas = await etiquetasDeEstados(usuario, PERMISO_PARA_VER, 'RENDICION');
  return {
    estados: ESTADOS_DE_RENDICION.map((codigo) => ({
      valor: codigo,
      etiqueta: etiquetaDe(etiquetas, codigo).etiqueta,
    })),
  };
}

// Nueva rendición (`/rendiciones/nueva`)

export const LISTADO_DE_TARJETAS_PARA_RENDIR = {
  ordenes: ['plazo', 'identificador'],
  ordenPorDefecto: 'plazo',
  direccionPorDefecto: 'asc',
} as const satisfies ConfiguracionDeListado<string, never>;

export type OrdenDeTarjetasParaRendir = (typeof LISTADO_DE_TARJETAS_PARA_RENDIR.ordenes)[number];
export type ParametrosDeTarjetasParaRendir = ParametrosDeListado<OrdenDeTarjetasParaRendir, never>;

export type TarjetaParaRendir = {
  id: string;
  identificador: string;
  montoInicial: number;
  estado: EtiquetaDeEstado;
  fechaEntrega: Date | null;
  fechaLimiteRendicion: Date | null;
  /** La rendición abierta de la tarjeta (RN-47), o null si se puede crear una. */
  abierta: { id: string; folio: string; estado: EtiquetaDeEstado } | null;
};

/**
 * Las tarjetas entregadas a cargo del usuario que puede rendir (RN-32): con la entrega registrada,
 * Asignadas, Bloqueadas o Vencidas, en una unidad del alcance de `rendiciones.crear`. Cada una dice
 * si ya tiene una rendición abierta (RN-47).
 */
export async function tarjetasParaRendir(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeTarjetasParaRendir,
): Promise<{ filas: TarjetaParaRendir[]; total: number }> {
  exigirPermiso(usuario, PERMISO_PARA_CREAR);
  const texto = normalizarIdentificador(parametros.busqueda);
  const where: Prisma.TarjetaWhereInput = {
    responsableCustodiaId: usuario.id,
    fechaEntrega: { not: null },
    estado: { in: [...ESTADOS_QUE_SE_RINDEN] as EstadoTarjeta[] },
    unidadCustodia: unidadesEnAlcance(usuario, PERMISO_PARA_CREAR),
    ...(texto ? { identificador: { contains: texto } } : {}),
  };
  const orden: Prisma.TarjetaOrderByWithRelationInput[] =
    parametros.orden === 'identificador'
      ? [{ identificador: parametros.direccion }]
      : [{ fechaLimiteRendicion: parametros.direccion }, { identificador: 'asc' }];
  const [total, tarjetas, estadosDeTarjeta, estadosDeRendicion] = await Promise.all([
    db.tarjeta.count({ where }),
    db.tarjeta.findMany({
      where,
      orderBy: orden,
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: {
        id: true,
        identificador: true,
        montoInicial: true,
        estado: true,
        fechaEntrega: true,
        fechaLimiteRendicion: true,
      },
    }),
    etiquetasDeEstados(usuario, PERMISO_PARA_CREAR, 'TARJETA'),
    etiquetasDeEstados(usuario, PERMISO_PARA_CREAR, 'RENDICION'),
  ]);
  const abiertas = await db.rendicion.findMany({
    where: {
      tarjetaId: { in: tarjetas.map((tarjeta) => tarjeta.id) },
      estado: { in: [...ESTADOS_ABIERTOS] },
    },
    select: { id: true, folio: true, estado: true, tarjetaId: true },
  });
  const abiertaDe = new Map(abiertas.map((rendicion) => [rendicion.tarjetaId, rendicion]));
  return {
    total,
    filas: tarjetas.map((tarjeta) => {
      const abierta = abiertaDe.get(tarjeta.id);
      return {
        id: tarjeta.id,
        identificador: tarjeta.identificador,
        montoInicial: tarjeta.montoInicial,
        estado: etiquetaDe(estadosDeTarjeta, tarjeta.estado),
        fechaEntrega: tarjeta.fechaEntrega,
        fechaLimiteRendicion: tarjeta.fechaLimiteRendicion,
        abierta: abierta
          ? {
              id: abierta.id,
              folio: abierta.folio,
              estado: etiquetaDe(estadosDeRendicion, abierta.estado),
            }
          : null,
      };
    }),
  };
}

// Detalle (`/rendiciones/[id]`)

export const LISTADO_DE_GASTOS = {
  ordenes: ['fecha', 'monto'],
  ordenPorDefecto: 'fecha',
  direccionPorDefecto: 'asc',
} as const satisfies ConfiguracionDeListado<string, never>;

export type OrdenDeGastos = (typeof LISTADO_DE_GASTOS.ordenes)[number];
export type ParametrosDeGastos = ParametrosDeListado<OrdenDeGastos, never>;

export type GastoDeLaRendicion = {
  id: string;
  version: number;
  fechaUtilizacion: Date;
  descripcion: string;
  categoria: { id: string; nombre: string };
  monto: number;
  tipoDocumento: TipoDeDocumento;
  numeroDocumento: string | null;
  estado: EtiquetaDeEstado;
  /** Se edita y se quita mientras la rendición está en borrador (RN-40). */
  registrado: boolean;
  /**
   * Un gasto anulado: quitado del borrador con su propio motivo (RN-40), o anulado con la rendición,
   * que lleva el motivo en su sección «Anulación».
   */
  anulacion: { motivo: string; conLaRendicion: boolean } | null;
  /** Respaldos vigentes del gasto (E.4), o null si el usuario no ve los documentos. */
  respaldos: number | null;
};

/** El envío a revisión de una rendición (RN-44 a RN-46; T4.4). */
export type EnvioDeLaRendicion = {
  tipo: string;
  enviadaEn: Date;
  numeroEnvio: number;
  flujo: string;
  /** Nivel actual de la revisión: «1 · Revisión de la unidad». */
  nivelActual: string;
  /** Niveles que la rendición copió del flujo al enviarse (RN-45). */
  cantidadDeNiveles: number;
  totalDeclarado: number;
  /** Solo en la final (RN-44). */
  saldoNoUtilizadoDeclarado: number | null;
};

export type DetalleDeRendicion = {
  id: string;
  folio: string;
  version: number;
  estado: EtiquetaDeEstado;
  borrador: boolean;
  creadoEn: Date;
  /**
   * La tarjeta, con sus totales (RN-38, RN-69): el monto, los gastos vigentes de todas sus
   * rendiciones y el saldo disponible.
   */
  tarjeta: {
    id: string;
    identificador: string;
    montoInicial: number;
    totalGastado: number;
    saldoDisponible: number;
  };
  /** Los gastos vigentes de otras rendiciones de la tarjeta (RN-38). */
  gastosDeOtrasRendiciones: number;
  /** El envío a revisión, o null si no se ha enviado. */
  envio: EnvioDeLaRendicion | null;
  asignacion: { id: string; folio: string };
  responsable: string;
  unidad: string;
  /** Datos de la anulación, si se anuló. */
  anulacion: { motivo: string; fecha: Date; por: string } | null;
  /** Suma y cantidad de los gastos vigentes (RN-40: un gasto quitado no suma). */
  totalDeGastos: number;
  cantidadDeGastos: number;
  gastos: { filas: GastoDeLaRendicion[]; total: number };
  /** Si el usuario ve la tarjeta y la asignación, para enlazarlas. */
  enlaces: { tarjeta: boolean; asignacion: boolean };
  /** Quien rinde, con `rendiciones.crear`, registra, edita y quita gastos en borrador. */
  puedeRegistrarGastos: boolean;
  /** `rendiciones.anular` sobre la unidad de la rendición, en borrador. */
  puedeAnular: boolean;
  /**
   * Quien rinde, con `rendiciones.enviar`, en borrador: «Enviar a revisión». Si algo lo impide
   * (RN-43), `impedimento` lo dice y el botón no se ofrece.
   */
  envioPosible: {
    impedimento: string | null;
    /** `rendicion.permite_parcial`: si no, solo «Final» (S-06). */
    permiteParcial: boolean;
    /** Gastos registrados que se enviarían, y su suma. */
    gastos: number;
    total: number;
  } | null;
  /** El comprobante de rendición enviada (RN-48), o null si no corresponde o no se puede descargar. */
  documentos: DocumentoParaDescargar[] | null;
  /** Valores activos de «Categorías de gasto», para el formulario. Vacío si no registra gastos. */
  categorias: OpcionDeCatalogo[];
  /** `documentos.ver` sobre la unidad de la rendición: ve sus respaldos (E.6). */
  veRespaldos: boolean;
  /** Días que admite la fecha de utilización (RN-36), o null si no registra gastos. */
  limitesDeLaFecha: LimitesDeLaFecha | null;
};

function ordenDeGastos(
  orden: OrdenDeGastos,
  direccion: 'asc' | 'desc',
): Prisma.GastoOrderByWithRelationInput[] {
  if (orden === 'monto') return [{ monto: direccion }, { creadoEn: 'asc' }];
  return [{ fechaUtilizacion: direccion }, { creadoEn: direccion }];
}

/** La rendición, con su folio, si el usuario la ve; si no, null. La usan el detalle y su historial. */
export async function buscarRendicionVisible(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<{ id: string; folio: string; estado: EtiquetaDeEstado } | null> {
  exigirPermiso(usuario, PERMISO_PARA_VER);
  if (!esIdentificador(id)) return null;
  const rendicion = await db.rendicion.findFirst({
    where: { id, ...rendicionesVisibles(usuario) },
    select: { id: true, folio: true, estado: true },
  });
  if (!rendicion) return null;
  const etiquetas = await etiquetasDeEstados(usuario, PERMISO_PARA_VER, 'RENDICION');
  return { ...rendicion, estado: etiquetaDe(etiquetas, rendicion.estado) };
}

/**
 * Detalle de una rendición que el usuario ve, con una página de sus gastos, o null si no existe o
 * está fuera de su alcance. Dice también qué puede hacer el usuario con ella.
 */
export async function obtenerDetalleDeRendicion(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDeGastos,
  ahora: Date = new Date(),
): Promise<DetalleDeRendicion | null> {
  exigirPermiso(usuario, PERMISO_PARA_VER);
  if (!esIdentificador(id)) return null;
  const rendicion = await db.rendicion.findFirst({
    where: { id, ...rendicionesVisibles(usuario) },
    select: {
      id: true,
      folio: true,
      version: true,
      estado: true,
      creadoEn: true,
      responsableId: true,
      motivoAnulacion: true,
      anuladaEn: true,
      anuladaPorId: true,
      anuladaPor: { select: { name: true } },
      tipo: true,
      enviadaEn: true,
      numeroEnvio: true,
      nivelActual: true,
      totalDeclarado: true,
      saldoNoUtilizadoDeclarado: true,
      flujo: { select: { nombre: true } },
      tarjeta: {
        select: {
          id: true,
          identificador: true,
          montoInicial: true,
          totalGastado: true,
          fechaEntrega: true,
          fechaVencimiento: true,
        },
      },
      asignacion: { select: { id: true, folio: true } },
      responsable: { select: { name: true } },
      unidad: { select: { codigo: true, nombre: true, ruta: true } },
    },
  });
  if (!rendicion) return null;

  const borrador = rendicion.estado === 'BORRADOR';
  const puedeRegistrarGastos =
    borrador &&
    rendicion.responsableId === usuario.id &&
    estaEnAlcance(usuario, PERMISO_PARA_CREAR, rendicion.unidad.ruta) &&
    rendicion.tarjeta.fechaEntrega !== null;
  const puedeAnular =
    borrador && estaEnAlcance(usuario, PERMISO_PARA_ANULAR, rendicion.unidad.ruta);
  const puedeEnviar =
    borrador &&
    rendicion.responsableId === usuario.id &&
    estaEnAlcance(usuario, PERMISO_PARA_ENVIAR, rendicion.unidad.ruta);
  const veRespaldos = estaEnAlcance(usuario, 'documentos.ver', rendicion.unidad.ruta);

  const dondeGastos: Prisma.GastoWhereInput = { rendicionId: rendicion.id };
  const [total, gastos, etiquetasDeRendicion, etiquetasDeGasto, totales] = await Promise.all([
    db.gasto.count({ where: dondeGastos }),
    db.gasto.findMany({
      where: dondeGastos,
      orderBy: ordenDeGastos(parametros.orden, parametros.direccion),
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: {
        id: true,
        version: true,
        fechaUtilizacion: true,
        descripcion: true,
        monto: true,
        tipoDocumento: true,
        numeroDocumento: true,
        estado: true,
        motivoAnulacion: true,
        anuladoEn: true,
        anuladoPorId: true,
        categoria: { select: { id: true, nombre: true } },
      },
    }),
    etiquetasDeEstados(usuario, PERMISO_PARA_VER, 'RENDICION'),
    etiquetasDeEstados(usuario, PERMISO_PARA_VER, 'GASTO'),
    totalesDeGastos([rendicion.id]),
  ]);
  const categorias = puedeRegistrarGastos
    ? await opcionesDeCatalogo(usuario, PERMISO_PARA_CREAR, 'CATEGORIA_GASTO')
    : [];
  const respaldos = veRespaldos
    ? await respaldosPorGasto(gastos.map((gasto) => gasto.id))
    : new Map<string, number>();
  const { fechaEntrega, fechaVencimiento } = rendicion.tarjeta;
  const vigentes = totales.get(rendicion.id);
  const envioPosible = puedeEnviar ? await envioDelBorrador(rendicion) : null;
  const envio = await envioDeLaRendicion(rendicion);
  const documentos = envio
    ? await documentosParaDescargar(
        usuario,
        { rendicionId: rendicion.id },
        [rendicion.unidad.ruta],
        ['COMPROBANTE_RENDICION'],
      )
    : null;

  return {
    id: rendicion.id,
    folio: rendicion.folio,
    version: rendicion.version,
    estado: etiquetaDe(etiquetasDeRendicion, rendicion.estado),
    borrador,
    creadoEn: rendicion.creadoEn,
    tarjeta: {
      id: rendicion.tarjeta.id,
      identificador: rendicion.tarjeta.identificador,
      montoInicial: rendicion.tarjeta.montoInicial,
      totalGastado: rendicion.tarjeta.totalGastado,
      saldoDisponible: saldoDisponible(rendicion.tarjeta),
    },
    gastosDeOtrasRendiciones: Math.max(rendicion.tarjeta.totalGastado - (vigentes?.monto ?? 0), 0),
    envio,
    asignacion: rendicion.asignacion,
    responsable: rendicion.responsable.name,
    unidad: nombreDe(rendicion.unidad),
    anulacion:
      rendicion.anuladaEn && rendicion.motivoAnulacion
        ? {
            motivo: rendicion.motivoAnulacion,
            fecha: rendicion.anuladaEn,
            por: rendicion.anuladaPor?.name ?? '',
          }
        : null,
    totalDeGastos: vigentes?.monto ?? 0,
    cantidadDeGastos: vigentes?.cantidad ?? 0,
    gastos: {
      total,
      filas: gastos.map((gasto) => ({
        id: gasto.id,
        version: gasto.version,
        fechaUtilizacion: gasto.fechaUtilizacion,
        descripcion: gasto.descripcion,
        categoria: gasto.categoria,
        monto: gasto.monto,
        tipoDocumento: gasto.tipoDocumento,
        numeroDocumento: gasto.numeroDocumento,
        estado: etiquetaDe(etiquetasDeGasto, gasto.estado),
        registrado: gasto.estado === 'REGISTRADO',
        anulacion: gasto.motivoAnulacion
          ? {
              motivo: gasto.motivoAnulacion,
              // Anular la rendición anula sus gastos registrados en el mismo instante, por la misma
              // persona y con el mismo motivo (supuestos de T4.2).
              conLaRendicion:
                gasto.motivoAnulacion === rendicion.motivoAnulacion &&
                gasto.anuladoPorId === rendicion.anuladaPorId &&
                gasto.anuladoEn?.getTime() === rendicion.anuladaEn?.getTime(),
            }
          : null,
        respaldos: veRespaldos ? (respaldos.get(gasto.id) ?? 0) : null,
      })),
    },
    enlaces: {
      // La unidad de la rendición custodiaba la tarjeta al crearla: quien la ve, ve la tarjeta
      // (docs/03, alcance de «Tarjeta») y la asignación, de la que era la unidad de destino.
      tarjeta: estaEnAlcance(usuario, 'tarjetas.ver', rendicion.unidad.ruta),
      asignacion: estaEnAlcance(usuario, 'asignaciones.ver', rendicion.unidad.ruta),
    },
    puedeRegistrarGastos,
    puedeAnular,
    envioPosible,
    documentos,
    categorias,
    veRespaldos,
    limitesDeLaFecha:
      puedeRegistrarGastos && fechaEntrega
        ? {
            hoy: aTextoDeDia(diaEnChileComoFecha(ahora)),
            entrega: aTextoDeDia(fechaEntrega),
            vencimiento: fechaVencimiento ? aTextoDeDia(fechaVencimiento) : null,
          }
        : null,
  };
}

/**
 * Lo que enviaría el borrador y lo que lo impide (RN-43, RN-44): sus gastos registrados, cuántos no
 * tienen respaldo vigente y los parámetros vigentes. El servidor lo vuelve a comprobar al enviar.
 */
async function envioDelBorrador(rendicion: {
  id: string;
  folio: string;
}): Promise<NonNullable<DetalleDeRendicion['envioPosible']>> {
  const registrados: Prisma.GastoWhereInput = { rendicionId: rendicion.id, estado: 'REGISTRADO' };
  const [suma, conRespaldo, parametros] = await Promise.all([
    db.gasto.aggregate({ where: registrados, _sum: { monto: true }, _count: { _all: true } }),
    db.gasto.count({
      where: {
        ...registrados,
        documentos: { some: { esVersionVigente: true, estado: 'VIGENTE' } },
      },
    }),
    leerParametros(['rendicion.permite_parcial', 'rendicion.exige_respaldo_por_gasto']),
  ]);
  const gastos = suma._count._all;
  return {
    impedimento: impedimentoParaEnviar({
      folio: rendicion.folio,
      gastos,
      gastosSinRespaldo: gastos - conRespaldo,
      exigeRespaldoPorGasto: parametros['rendicion.exige_respaldo_por_gasto'],
    }),
    permiteParcial: parametros['rendicion.permite_parcial'],
    gastos,
    total: suma._sum.monto ?? 0,
  };
}

/** El envío de la rendición con su flujo y sus niveles copiados, o null si no se ha enviado. */
async function envioDeLaRendicion(rendicion: {
  id: string;
  tipo: 'PARCIAL' | 'FINAL' | null;
  enviadaEn: Date | null;
  numeroEnvio: number | null;
  nivelActual: number | null;
  totalDeclarado: number | null;
  saldoNoUtilizadoDeclarado: number | null;
  flujo: { nombre: string } | null;
}): Promise<EnvioDeLaRendicion | null> {
  const { tipo, enviadaEn, numeroEnvio, nivelActual, totalDeclarado, flujo } = rendicion;
  if (!tipo || !enviadaEn || !numeroEnvio || !nivelActual || totalDeclarado === null || !flujo) {
    return null;
  }
  const niveles = await db.rendicionNivel.findMany({
    where: { rendicionId: rendicion.id },
    orderBy: { orden: 'asc' },
    select: { orden: true, nombre: true },
  });
  const actual = niveles.find((nivel) => nivel.orden === nivelActual);
  return {
    tipo: TIPOS_DE_RENDICION[tipo],
    enviadaEn,
    numeroEnvio,
    flujo: flujo.nombre,
    nivelActual: actual ? `${actual.orden} · ${actual.nombre}` : String(nivelActual),
    cantidadDeNiveles: niveles.length,
    totalDeclarado,
    saldoNoUtilizadoDeclarado: rendicion.saldoNoUtilizadoDeclarado,
  };
}

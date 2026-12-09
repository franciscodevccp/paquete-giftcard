import { z } from 'zod';

import type { Prisma } from '@/generated/prisma/client';
import { periodoEnChile } from '@/lib/fechas';
import { formatearFecha } from '@/lib/formato';
import type { ConfiguracionDeListado, ParametrosDeListado } from '@/lib/listados';
import { normalizarIdentificador } from '@/lib/tarjetas';
import { ESTADOS_DE_TRASPASO, perteneceALaUnidadOSuperior } from '@/lib/traspasos';
import type { TonoDeEstado } from '@/lib/estados';
import { db } from '@/server/db';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import {
  estaEnAlcance,
  exigirPermiso,
  tienePermiso,
  unidadesEnAlcance,
} from '@/server/permisos/verificar';

import { documentosParaDescargar, type DocumentoParaDescargar } from './documentos';

/**
 * Traspasos de custodia (D.6; RN-26): el listado, el comprobante de cada traspaso y lo que necesita
 * el formulario de un traspaso nuevo. Un traspaso se ve con `asignaciones.ver` sobre su unidad de
 * origen o la de destino; el formulario ofrece solo lo que está en el alcance de
 * `asignaciones.traspasar` (docs/03-roles-y-permisos.md, «Reglas de alcance»).
 */

const PERMISO_PARA_VER: ClaveDePermiso = 'asignaciones.ver';
const PERMISO_PARA_TRASPASAR: ClaveDePermiso = 'asignaciones.traspasar';

/** Estado de las tarjetas que se traspasan (RN-26). */
const ESTADO_QUE_SE_TRASPASA = 'DISPONIBLE';

type Opcion = { valor: string; etiqueta: string };
type Estado = { etiqueta: string; tono: TonoDeEstado };

const nombreDe = (unidad: { codigo: string; nombre: string }) =>
  `${unidad.codigo} · ${unidad.nombre}`;

const UNIDAD = { select: { codigo: true, nombre: true } } as const;
const UNIDAD_CON_RUTA = { select: { codigo: true, nombre: true, ruta: true } } as const;

function esIdentificador(id: string): boolean {
  return z.uuid().safeParse(id).success;
}

/** Los traspasos que el usuario ve: su unidad de origen o la de destino está en su alcance. */
function traspasosVisibles(usuario: ContextoDeUsuario): Prisma.TraspasoWhereInput {
  const alcance = unidadesEnAlcance(usuario, PERMISO_PARA_VER);
  return { OR: [{ unidadOrigen: alcance }, { unidadDestino: alcance }] };
}

// Listado (`/asignaciones/traspasos`)

export const LISTADO_DE_TRASPASOS = {
  ordenes: ['fecha', 'tarjetas'],
  ordenPorDefecto: 'fecha',
  direccionPorDefecto: 'desc',
  filtros: {
    /** Unidad de origen o de destino. */
    unidad: 'identificador',
    desde: 'dia',
    hasta: 'dia',
  },
} as const satisfies ConfiguracionDeListado<string, string>;

export type OrdenDeTraspasos = (typeof LISTADO_DE_TRASPASOS.ordenes)[number];
export type FiltroDeTraspasos = keyof typeof LISTADO_DE_TRASPASOS.filtros;
/** La búsqueda (`q`) es por folio, sin distinguir mayúsculas. */
export type ParametrosDeTraspasos = ParametrosDeListado<OrdenDeTraspasos, FiltroDeTraspasos>;

export type FilaDeTraspaso = {
  id: string;
  folio: string;
  fecha: Date;
  unidadOrigen: string;
  unidadDestino: string;
  entrega: string;
  recibe: string;
  tarjetas: number;
  estado: Estado;
};

function ordenDeTraspasos(
  orden: OrdenDeTraspasos,
  direccion: 'asc' | 'desc',
): Prisma.TraspasoOrderByWithRelationInput[] {
  if (orden === 'tarjetas') {
    return [{ tarjetas: { _count: direccion } }, { fecha: 'desc' }, { id: 'desc' }];
  }
  return [{ fecha: direccion }, { id: direccion }];
}

/** Traspasos del alcance del usuario, con los filtros y el orden pedidos, de a una página. */
export async function listarTraspasos(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeTraspasos,
): Promise<{ filas: FilaDeTraspaso[]; total: number }> {
  exigirPermiso(usuario, PERMISO_PARA_VER);
  const { busqueda, filtros } = parametros;
  const folio = busqueda.replace(/\s+/g, '');
  const where: Prisma.TraspasoWhereInput = {
    AND: [
      traspasosVisibles(usuario),
      folio ? { folio: { contains: folio, mode: 'insensitive' } } : {},
      filtros.unidad
        ? { OR: [{ unidadOrigenId: filtros.unidad }, { unidadDestinoId: filtros.unidad }] }
        : {},
      filtros.desde || filtros.hasta ? { fecha: periodoEnChile(filtros.desde, filtros.hasta) } : {},
    ],
  };
  const [total, traspasos] = await Promise.all([
    db.traspaso.count({ where }),
    db.traspaso.findMany({
      where,
      orderBy: ordenDeTraspasos(parametros.orden, parametros.direccion),
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: {
        id: true,
        folio: true,
        fecha: true,
        estado: true,
        unidadOrigen: UNIDAD,
        unidadDestino: UNIDAD,
        entregadoPor: { select: { name: true } },
        recibidoPor: { select: { name: true } },
        _count: { select: { tarjetas: true } },
      },
    }),
  ]);
  return {
    total,
    filas: traspasos.map((traspaso) => ({
      id: traspaso.id,
      folio: traspaso.folio,
      fecha: traspaso.fecha,
      unidadOrigen: nombreDe(traspaso.unidadOrigen),
      unidadDestino: nombreDe(traspaso.unidadDestino),
      entrega: traspaso.entregadoPor.name,
      recibe: traspaso.recibidoPor.name,
      tarjetas: traspaso._count.tarjetas,
      estado: ESTADOS_DE_TRASPASO[traspaso.estado],
    })),
  };
}

/** Unidades del filtro del listado: las del alcance del usuario. */
export async function opcionesDelListadoDeTraspasos(
  usuario: ContextoDeUsuario,
): Promise<{ unidades: Opcion[] }> {
  exigirPermiso(usuario, PERMISO_PARA_VER);
  const unidades = await db.unidadOrganizacional.findMany({
    where: unidadesEnAlcance(usuario, PERMISO_PARA_VER),
    orderBy: { codigo: 'asc' },
    select: { id: true, codigo: true, nombre: true },
  });
  return { unidades: unidades.map((unidad) => ({ valor: unidad.id, etiqueta: nombreDe(unidad) })) };
}

// Comprobante (`/asignaciones/traspasos/[id]`)

export type TarjetaDelTraspaso = {
  id: string;
  identificador: string;
  /** Monto asignado al momento del traspaso. */
  monto: number;
};

export type ComprobanteDeTraspaso = {
  id: string;
  folio: string;
  fecha: Date;
  estado: Estado;
  unidadOrigen: string;
  unidadDestino: string;
  entrega: { nombre: string; cargo: string | null };
  recibe: { nombre: string; cargo: string | null };
  observacion: string | null;
  registradoPor: string | null;
  tarjetas: TarjetaDelTraspaso[];
  montoTotal: number;
  /** El usuario abre las fichas de las tarjetas: tiene `tarjetas.ver`. */
  enlazarTarjetas: boolean;
  /** El comprobante de traspaso en PDF (O.4), para quien puede descargarlo; si no, null. */
  documentos: DocumentoParaDescargar[] | null;
};

/** Folio de un traspaso que el usuario ve, o null si no existe o está fuera de su alcance. */
export async function buscarTraspasoVisible(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<{ id: string; folio: string } | null> {
  if (!tienePermiso(usuario, PERMISO_PARA_VER) || !esIdentificador(id)) return null;
  return db.traspaso.findFirst({
    where: { AND: [{ id }, traspasosVisibles(usuario)] },
    select: { id: true, folio: true },
  });
}

/**
 * Comprobante de un traspaso que el usuario ve (D.6, RN-26): sus datos y sus tarjetas, con el monto
 * asignado de cada una al momento del traspaso. Null si no existe o está fuera de su alcance.
 */
export async function obtenerComprobanteDeTraspaso(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<ComprobanteDeTraspaso | null> {
  if (!tienePermiso(usuario, PERMISO_PARA_VER) || !esIdentificador(id)) return null;
  const traspaso = await db.traspaso.findFirst({
    where: { AND: [{ id }, traspasosVisibles(usuario)] },
    select: {
      id: true,
      folio: true,
      fecha: true,
      estado: true,
      observacion: true,
      unidadOrigen: UNIDAD_CON_RUTA,
      unidadDestino: UNIDAD_CON_RUTA,
      entregadoPor: { select: { name: true, cargo: true } },
      recibidoPor: { select: { name: true, cargo: true } },
      creadoPor: { select: { name: true } },
    },
  });
  if (!traspaso) return null;
  const [movimientos, documentos] = await Promise.all([
    db.movimientoTarjeta.findMany({
      where: { tipo: 'TRASPASO_CUSTODIA', referenciaTipo: 'Traspaso', referenciaId: traspaso.id },
      orderBy: { tarjeta: { identificador: 'asc' } },
      select: { monto: true, tarjeta: { select: { id: true, identificador: true } } },
    }),
    documentosParaDescargar(
      usuario,
      { traspasoId: traspaso.id },
      [traspaso.unidadOrigen.ruta, traspaso.unidadDestino.ruta],
      ['COMPROBANTE_TRASPASO'],
    ),
  ]);
  const tarjetas = movimientos.map((movimiento) => ({
    id: movimiento.tarjeta.id,
    identificador: movimiento.tarjeta.identificador,
    monto: movimiento.monto ?? 0,
  }));
  return {
    id: traspaso.id,
    folio: traspaso.folio,
    fecha: traspaso.fecha,
    estado: ESTADOS_DE_TRASPASO[traspaso.estado],
    unidadOrigen: nombreDe(traspaso.unidadOrigen),
    unidadDestino: nombreDe(traspaso.unidadDestino),
    entrega: { nombre: traspaso.entregadoPor.name, cargo: traspaso.entregadoPor.cargo },
    recibe: { nombre: traspaso.recibidoPor.name, cargo: traspaso.recibidoPor.cargo },
    observacion: traspaso.observacion,
    registradoPor: traspaso.creadoPor?.name ?? null,
    tarjetas,
    montoTotal: tarjetas.reduce((suma, tarjeta) => suma + tarjeta.monto, 0),
    enlazarTarjetas: tienePermiso(usuario, 'tarjetas.ver'),
    documentos,
  };
}

// Traspaso nuevo (`/asignaciones/traspasos/nuevo`)

/** Tarjetas Disponibles de la unidad de origen, para elegir las del traspaso. */
export const LISTADO_DE_TARJETAS_PARA_TRASPASAR = {
  ordenes: ['identificador'],
  ordenPorDefecto: 'identificador',
  filtros: { origen: 'identificador', lote: 'identificador' },
} as const satisfies ConfiguracionDeListado<string, string>;

export type ParametrosDeTarjetasParaTraspasar = ParametrosDeListado<
  'identificador',
  keyof typeof LISTADO_DE_TARJETAS_PARA_TRASPASAR.filtros
>;

export type TarjetaParaTraspasar = {
  id: string;
  identificador: string;
  montoInicial: number;
  fechaVencimiento: Date | null;
  /** Archivo del lote de carga, o null si se registró una a una. */
  lote: string | null;
};

export type UnidadParaTraspasar = Opcion & { ruta: string };

/** Una persona que puede entregar o recibir: su unidad principal decide de qué unidades. */
export type PersonaParaTraspasar = Opcion & { ruta: string };

export type OpcionesParaTraspasar = {
  /** Unidades del alcance que custodian alguna tarjeta Disponible. */
  origenes: Opcion[];
  /** Unidades activas del alcance. */
  destinos: UnidadParaTraspasar[];
  /** Usuarios activos con su unidad principal en el alcance. */
  personas: PersonaParaTraspasar[];
};

/** Opciones del formulario: todo dentro del alcance de `asignaciones.traspasar`. */
export async function opcionesParaTraspasar(
  usuario: ContextoDeUsuario,
): Promise<OpcionesParaTraspasar> {
  exigirPermiso(usuario, PERMISO_PARA_TRASPASAR);
  const alcance = unidadesEnAlcance(usuario, PERMISO_PARA_TRASPASAR);
  const [origenes, destinos, personas] = await Promise.all([
    db.unidadOrganizacional.findMany({
      where: { AND: [alcance, { tarjetas: { some: { estado: ESTADO_QUE_SE_TRASPASA } } }] },
      orderBy: { codigo: 'asc' },
      select: { id: true, codigo: true, nombre: true },
    }),
    db.unidadOrganizacional.findMany({
      where: { AND: [alcance, { activa: true }] },
      orderBy: { codigo: 'asc' },
      select: { id: true, codigo: true, nombre: true, ruta: true },
    }),
    db.user.findMany({
      where: { estado: 'ACTIVO', unidadPrincipal: alcance },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true, unidadPrincipal: { select: { codigo: true, ruta: true } } },
    }),
  ]);
  return {
    origenes: origenes.map((unidad) => ({ valor: unidad.id, etiqueta: nombreDe(unidad) })),
    destinos: destinos.map((unidad) => ({
      valor: unidad.id,
      etiqueta: nombreDe(unidad),
      ruta: unidad.ruta,
    })),
    personas: personas.map((persona) => ({
      valor: persona.id,
      etiqueta: `${persona.name} · ${persona.unidadPrincipal.codigo}`,
      ruta: persona.unidadPrincipal.ruta,
    })),
  };
}

export type TarjetasParaTraspasar = {
  origen: UnidadParaTraspasar;
  filas: TarjetaParaTraspasar[];
  total: number;
  /** Lotes de carga con tarjetas Disponibles en la unidad de origen, para el filtro. */
  lotes: Opcion[];
  /** Quienes pueden entregar: pertenecen a la unidad de origen o a una superior. */
  entregan: Opcion[];
};

/**
 * Tarjetas Disponibles que custodia la unidad de origen, con búsqueda por identificador, filtro por
 * lote y paginación. Null si no se eligió la unidad o está fuera del alcance de
 * `asignaciones.traspasar`.
 */
export async function tarjetasParaTraspasar(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeTarjetasParaTraspasar,
  personas: readonly PersonaParaTraspasar[],
): Promise<TarjetasParaTraspasar | null> {
  exigirPermiso(usuario, PERMISO_PARA_TRASPASAR);
  const origenId = parametros.filtros.origen;
  if (!origenId) return null;
  const origen = await db.unidadOrganizacional.findFirst({
    where: { AND: [{ id: origenId }, unidadesEnAlcance(usuario, PERMISO_PARA_TRASPASAR)] },
    select: { id: true, codigo: true, nombre: true, ruta: true },
  });
  if (!origen || !estaEnAlcance(usuario, PERMISO_PARA_TRASPASAR, origen.ruta)) return null;

  const identificador = normalizarIdentificador(parametros.busqueda);
  const where: Prisma.TarjetaWhereInput = {
    AND: [
      { unidadCustodiaId: origen.id, estado: ESTADO_QUE_SE_TRASPASA },
      identificador ? { identificador: { contains: identificador } } : {},
      parametros.filtros.lote ? { loteCargaId: parametros.filtros.lote } : {},
    ],
  };
  const [total, tarjetas, lotes] = await Promise.all([
    db.tarjeta.count({ where }),
    db.tarjeta.findMany({
      where,
      orderBy: { identificador: parametros.direccion },
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: {
        id: true,
        identificador: true,
        montoInicial: true,
        fechaVencimiento: true,
        loteCarga: {
          select: {
            documentos: { select: { nombreOriginal: true }, orderBy: { subidoEn: 'asc' }, take: 1 },
          },
        },
      },
    }),
    db.loteCarga.findMany({
      where: {
        tarjetas: { some: { unidadCustodiaId: origen.id, estado: ESTADO_QUE_SE_TRASPASA } },
      },
      orderBy: [{ creadoEn: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        creadoEn: true,
        documentos: { select: { nombreOriginal: true }, orderBy: { subidoEn: 'asc' }, take: 1 },
      },
    }),
  ]);
  return {
    origen: { valor: origen.id, etiqueta: nombreDe(origen), ruta: origen.ruta },
    total,
    filas: tarjetas.map((tarjeta) => ({
      id: tarjeta.id,
      identificador: tarjeta.identificador,
      montoInicial: tarjeta.montoInicial,
      fechaVencimiento: tarjeta.fechaVencimiento,
      lote: tarjeta.loteCarga
        ? (tarjeta.loteCarga.documentos[0]?.nombreOriginal ?? 'Sin archivo')
        : null,
    })),
    lotes: lotes.map((lote) => ({
      valor: lote.id,
      etiqueta: `${lote.documentos[0]?.nombreOriginal ?? 'Sin archivo'} · ${formatearFecha(lote.creadoEn)}`,
    })),
    entregan: personas
      .filter((persona) => perteneceALaUnidadOSuperior(persona.ruta, origen.ruta))
      .map(({ valor, etiqueta }) => ({ valor, etiqueta })),
  };
}

import { z } from 'zod';

import type { Prisma } from '@/generated/prisma/client';
import type { ConfiguracionDeListado, ParametrosDeListado } from '@/lib/listados';
import {
  AVISOS_EN_LA_FRANJA,
  estadoDelAviso,
  finRealDelAviso,
  PRIMER_ANIO_DE_INFORME,
  type EstadoDeAviso,
} from '@/lib/mantenciones';
import type { ClienteDeTransaccion } from '@/server/acciones/cliente';
import { db } from '@/server/db';
import {
  ANTECEDENTE_MAXIMO_DIAS,
  calcularDisponibilidad,
  mesDe,
  periodoDelMes,
  type Disponibilidad,
  type Intervalo,
  type Mes,
} from '@/server/disponibilidad';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { tieneAlcanceNacional, tienePermiso } from '@/server/permisos/verificar';

/**
 * Lecturas de los avisos de mantención y de la disponibilidad (K.14 a K.17; RN-122 y RN-123;
 * supuestos de T10.3 en docs/05-reglas-de-negocio.md, sección 9). Valen para toda la institución:
 * los avisos se administran con `soporte.publicar_avisos` de alcance nacional, y la disponibilidad
 * la ve todo usuario con `soporte.crear_ticket`. La franja y la página de mantención no reciben un
 * usuario: se muestran a todos, también antes de ingresar (docs/03-roles-y-permisos.md).
 */

const PERMISO_DE_SOPORTE = 'soporte.publicar_avisos';
const PERMISO_DE_CONSULTA = 'soporte.crear_ticket';
const UNA_HORA = 60 * 60 * 1000;
const UN_DIA = 24 * UNA_HORA;

function puedeAdministrar(usuario: ContextoDeUsuario): boolean {
  return tieneAlcanceNacional(usuario, PERMISO_DE_SOPORTE);
}

/** Avisos que no terminaron: ni cancelados ni finalizados, y con su fin por delante. */
function vigentes(ahora: Date): Prisma.AvisoMantencionWhereInput {
  return { canceladoEn: null, finalizadaEn: null, fin: { gt: ahora } };
}

// Medición

/** Una mantención avisada y autorizada, hasta su fin real. */
export type MantencionDelPeriodo = {
  id: string;
  titulo: string;
  inicio: Date;
  hasta: Date;
  autorizadaPor: string;
};

export type Medicion = {
  disponibilidad: Disponibilidad;
  mantenciones: MantencionDelPeriodo[];
  /** La última respuesta al monitor dentro del período. */
  ultimaRespuesta: Date | null;
};

/**
 * La disponibilidad de un período (K.14): los minutos en que la plataforma respondió al monitor, la
 * última respuesta de los días anteriores, la primera después, y las mantenciones avisadas y
 * autorizadas que lo tocan. Las consultas van una tras otra: dentro de una transacción, Prisma no
 * admite consultas en paralelo (docs/07, trampas).
 */
export async function medirDisponibilidad(
  cliente: ClienteDeTransaccion,
  periodo: Intervalo,
): Promise<Medicion> {
  const dentro = await cliente.chequeoMonitor.findMany({
    where: { minuto: { gte: periodo.desde, lt: periodo.hasta } },
    orderBy: { minuto: 'asc' },
    select: { minuto: true },
  });
  const antecedente = await cliente.chequeoMonitor.findFirst({
    where: {
      minuto: {
        gte: new Date(periodo.desde.getTime() - ANTECEDENTE_MAXIMO_DIAS * UN_DIA),
        lt: periodo.desde,
      },
    },
    orderBy: { minuto: 'desc' },
    select: { minuto: true },
  });
  const siguiente = await cliente.chequeoMonitor.findFirst({
    where: { minuto: { gte: periodo.hasta } },
    orderBy: { minuto: 'asc' },
    select: { minuto: true },
  });
  const avisos = await cliente.avisoMantencion.findMany({
    where: {
      autorizadaPor: { not: null },
      canceladoEn: null,
      inicio: { lt: periodo.hasta },
      fin: { gt: periodo.desde },
    },
    orderBy: [{ inicio: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      titulo: true,
      inicio: true,
      fin: true,
      finalizadaEn: true,
      canceladoEn: true,
      autorizadaPor: true,
    },
  });
  const mantenciones = avisos
    .map((aviso) => ({
      id: aviso.id,
      titulo: aviso.titulo,
      inicio: aviso.inicio,
      hasta: finRealDelAviso(aviso),
      autorizadaPor: aviso.autorizadaPor ?? '',
    }))
    .filter((mantencion) => mantencion.hasta > periodo.desde);

  const minutos = [
    ...(antecedente ? [antecedente.minuto] : []),
    ...dentro.map(({ minuto }) => minuto),
    ...(siguiente ? [siguiente.minuto] : []),
  ];
  return {
    disponibilidad: calcularDisponibilidad({
      periodo,
      minutos,
      mantenciones: mantenciones.map(({ inicio, hasta }) => ({ desde: inicio, hasta })),
    }),
    mantenciones,
    ultimaRespuesta: dentro.at(-1)?.minuto ?? null,
  };
}

// Franja y página de mantención (RN-123): para todos, sin usuario

export type AvisoDeLaFranja = {
  id: string;
  titulo: string;
  mensaje: string;
  inicio: Date;
  fin: Date;
  enCurso: boolean;
};

/** Los avisos programados y en curso, hasta tres por su inicio, y cuántos hay en total. */
export async function avisosParaLaFranja(
  ahora = new Date(),
): Promise<{ avisos: AvisoDeLaFranja[]; total: number }> {
  const where = vigentes(ahora);
  const [avisos, total] = await Promise.all([
    db.avisoMantencion.findMany({
      where,
      orderBy: [{ inicio: 'asc' }, { id: 'asc' }],
      take: AVISOS_EN_LA_FRANJA,
      select: { id: true, titulo: true, mensaje: true, inicio: true, fin: true },
    }),
    db.avisoMantencion.count({ where }),
  ]);
  return { avisos: avisos.map((aviso) => ({ ...aviso, enCurso: aviso.inicio <= ahora })), total };
}

/** La mantención en curso que termina más tarde, para la hora estimada de término. */
export async function mantencionEnCurso(
  ahora = new Date(),
): Promise<{ titulo: string; fin: Date } | null> {
  return db.avisoMantencion.findFirst({
    where: { ...vigentes(ahora), inicio: { lte: ahora } },
    orderBy: { fin: 'desc' },
    select: { titulo: true, fin: true },
  });
}

// Avisos (`/administracion/avisos`)

export const LISTADO_DE_AVISOS = {
  ordenes: ['inicio', 'publicadoEn'],
  ordenPorDefecto: 'inicio',
  direccionPorDefecto: 'desc',
  filtros: { estado: ['PROGRAMADO', 'EN_CURSO', 'FINALIZADO', 'CANCELADO'] },
} as const satisfies ConfiguracionDeListado<string, string>;

export type OrdenDeAvisos = (typeof LISTADO_DE_AVISOS.ordenes)[number];
export type ParametrosDeAvisos = ParametrosDeListado<
  OrdenDeAvisos,
  keyof typeof LISTADO_DE_AVISOS.filtros
>;

export type FilaDeAviso = {
  id: string;
  titulo: string;
  inicio: Date;
  fin: Date;
  estado: EstadoDeAviso;
  fueraDePlazo: boolean;
  enHorarioLaboral: boolean;
  autorizada: boolean;
  publicadoEn: Date;
};

const COLUMNAS_DEL_AVISO = {
  id: true,
  titulo: true,
  inicio: true,
  fin: true,
  finalizadaEn: true,
  canceladoEn: true,
  fueraDePlazo: true,
  enHorarioLaboral: true,
  autorizadaPor: true,
  publicadoEn: true,
} as const satisfies Prisma.AvisoMantencionSelect;

/** La condición de un estado, que sale de las fechas. */
function condicionDelEstado(estado: string, ahora: Date): Prisma.AvisoMantencionWhereInput {
  switch (estado) {
    case 'PROGRAMADO':
      return { canceladoEn: null, finalizadaEn: null, inicio: { gt: ahora } };
    case 'EN_CURSO':
      return { ...vigentes(ahora), inicio: { lte: ahora } };
    case 'FINALIZADO':
      return { canceladoEn: null, OR: [{ finalizadaEn: { not: null } }, { fin: { lte: ahora } }] };
    case 'CANCELADO':
      return { canceladoEn: { not: null } };
    default:
      return {};
  }
}

/**
 * Avisos de mantención con búsqueda por título, filtro por estado y orden por inicio o publicación,
 * paginados en el servidor. Vacío si el usuario no los administra.
 */
export async function listarAvisos(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeAvisos,
  ahora = new Date(),
): Promise<{ filas: FilaDeAviso[]; total: number }> {
  if (!puedeAdministrar(usuario)) return { filas: [], total: 0 };
  const { busqueda, filtros } = parametros;
  const where: Prisma.AvisoMantencionWhereInput = {
    AND: [
      busqueda.trim() ? { titulo: { contains: busqueda.trim(), mode: 'insensitive' } } : {},
      filtros.estado ? condicionDelEstado(filtros.estado, ahora) : {},
    ],
  };
  const [total, avisos] = await Promise.all([
    db.avisoMantencion.count({ where }),
    db.avisoMantencion.findMany({
      where,
      orderBy: [{ [parametros.orden]: parametros.direccion }, { id: 'asc' }],
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: COLUMNAS_DEL_AVISO,
    }),
  ]);
  return {
    total,
    filas: avisos.map((aviso) => ({
      id: aviso.id,
      titulo: aviso.titulo,
      inicio: aviso.inicio,
      fin: aviso.fin,
      estado: estadoDelAviso(aviso, ahora),
      fueraDePlazo: aviso.fueraDePlazo,
      enHorarioLaboral: aviso.enHorarioLaboral,
      autorizada: aviso.autorizadaPor !== null,
      publicadoEn: aviso.publicadoEn,
    })),
  };
}

export type DetalleDeAviso = {
  id: string;
  titulo: string;
  mensaje: string;
  inicio: Date;
  fin: Date;
  estado: EstadoDeAviso;
  fueraDePlazo: boolean;
  enHorarioLaboral: boolean;
  justificacion: string | null;
  autorizadaPor: string | null;
  autorizacionRegistradaEn: Date | null;
  publicadoEn: Date;
  publicadoPor: string;
  finalizadaEn: Date | null;
  canceladoEn: Date | null;
  motivoCancelacion: string | null;
  version: number;
};

/** Un aviso, o null si no existe o el usuario no administra los avisos. */
export async function obtenerAviso(
  usuario: ContextoDeUsuario,
  id: string,
  ahora = new Date(),
): Promise<DetalleDeAviso | null> {
  if (!puedeAdministrar(usuario) || !z.uuid().safeParse(id).success) return null;
  const aviso = await db.avisoMantencion.findUnique({
    where: { id },
    select: {
      id: true,
      titulo: true,
      mensaje: true,
      inicio: true,
      fin: true,
      fueraDePlazo: true,
      enHorarioLaboral: true,
      justificacion: true,
      autorizadaPor: true,
      autorizacionRegistradaEn: true,
      publicadoEn: true,
      publicadoPor: { select: { name: true } },
      finalizadaEn: true,
      canceladoEn: true,
      motivoCancelacion: true,
      version: true,
    },
  });
  if (!aviso) return null;
  const { publicadoPor, ...datos } = aviso;
  return { ...datos, publicadoPor: publicadoPor.name, estado: estadoDelAviso(aviso, ahora) };
}

// Disponibilidad del servicio (`/soporte/disponibilidad`)

/** La disponibilidad del mes en curso hasta ahora, o null sin `soporte.crear_ticket`. */
export async function disponibilidadDelMesEnCurso(
  usuario: ContextoDeUsuario,
  ahora = new Date(),
): Promise<(Medicion & { mes: Mes }) | null> {
  if (!tienePermiso(usuario, PERMISO_DE_CONSULTA)) return null;
  const mes = mesDe(ahora);
  const medicion = await medirDisponibilidad(db, { desde: periodoDelMes(mes).desde, hasta: ahora });
  return { ...medicion, mes };
}

/** Las mantenciones programadas y en curso, por su inicio (hasta 50). */
export async function mantencionesProgramadas(
  usuario: ContextoDeUsuario,
  ahora = new Date(),
): Promise<Omit<FilaDeAviso, 'publicadoEn'>[]> {
  if (!tienePermiso(usuario, PERMISO_DE_CONSULTA)) return [];
  const avisos = await db.avisoMantencion.findMany({
    where: vigentes(ahora),
    orderBy: [{ inicio: 'asc' }, { id: 'asc' }],
    take: 50,
    select: COLUMNAS_DEL_AVISO,
  });
  return avisos.map((aviso) => ({
    id: aviso.id,
    titulo: aviso.titulo,
    inicio: aviso.inicio,
    fin: aviso.fin,
    estado: estadoDelAviso(aviso, ahora),
    fueraDePlazo: aviso.fueraDePlazo,
    enHorarioLaboral: aviso.enHorarioLaboral,
    autorizada: aviso.autorizadaPor !== null,
  }));
}

export const LISTADO_DE_INFORMES = {
  ordenes: ['mes'],
  ordenPorDefecto: 'mes',
  direccionPorDefecto: 'desc',
  filtros: {
    /** Un año de cuatro cifras. */
    anio: 'texto',
    resultado: ['CUMPLE', 'NO_CUMPLE', 'SIN_MEDICION'],
  },
} as const satisfies ConfiguracionDeListado<string, string>;

export type ParametrosDeInformes = ParametrosDeListado<
  'mes',
  keyof typeof LISTADO_DE_INFORMES.filtros
>;

/** El año del filtro, si es uno de cuatro cifras desde el primero que admite un informe. */
function anioDelFiltro(texto: string | undefined): number | null {
  if (!texto || !/^\d{4}$/.test(texto)) return null;
  const anio = Number(texto);
  return anio >= PRIMER_ANIO_DE_INFORME ? anio : null;
}

/** El resultado del filtro, ya validado contra la lista de `LISTADO_DE_INFORMES`. */
function condicionDelResultado(resultado: string): Prisma.InformeDisponibilidadWhereInput {
  switch (resultado) {
    case 'CUMPLE':
      return { cumpleMeta: true };
    case 'NO_CUMPLE':
      return { cumpleMeta: false };
    default:
      return { cumpleMeta: null };
  }
}

export type FilaDeInforme = {
  id: string;
  anio: number;
  mes: number;
  porcentajeCentesimas: number | null;
  cumpleMeta: boolean | null;
  minutosCaida: number;
  minutosMantencion: number;
  generadoEn: Date;
  /** Quién lo generó, o null si lo generó la plataforma. */
  generadoPor: string | null;
};

/**
 * Los informes mensuales, del mes más reciente al más antiguo, con filtros por año y por resultado,
 * paginados en el servidor. Sin búsqueda: hay uno por mes.
 */
export async function listarInformes(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeInformes,
): Promise<{ filas: FilaDeInforme[]; total: number }> {
  if (!tienePermiso(usuario, PERMISO_DE_CONSULTA)) return { filas: [], total: 0 };
  const { filtros } = parametros;
  const anio = anioDelFiltro(filtros.anio);
  const where: Prisma.InformeDisponibilidadWhereInput = {
    AND: [anio ? { anio } : {}, filtros.resultado ? condicionDelResultado(filtros.resultado) : {}],
  };
  const [total, informes] = await Promise.all([
    db.informeDisponibilidad.count({ where }),
    db.informeDisponibilidad.findMany({
      where,
      orderBy: [{ anio: parametros.direccion }, { mes: parametros.direccion }],
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: {
        id: true,
        anio: true,
        mes: true,
        porcentajeCentesimas: true,
        cumpleMeta: true,
        minutosCaida: true,
        minutosMantencion: true,
        generadoEn: true,
        generadoPor: { select: { name: true } },
      },
    }),
  ]);
  return {
    total,
    filas: informes.map(({ generadoPor, ...informe }) => ({
      ...informe,
      generadoPor: generadoPor?.name ?? null,
    })),
  };
}

/** Los años que tienen informes, del más reciente al más antiguo, para el filtro «Año». */
export async function aniosDeLosInformes(usuario: ContextoDeUsuario): Promise<number[]> {
  if (!tienePermiso(usuario, PERMISO_DE_CONSULTA)) return [];
  const filas = await db.informeDisponibilidad.findMany({
    distinct: ['anio'],
    orderBy: { anio: 'desc' },
    select: { anio: true },
  });
  return filas.map(({ anio }) => anio);
}

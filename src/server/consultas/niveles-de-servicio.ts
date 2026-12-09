import { z } from 'zod';

import type { Prisma } from '@/generated/prisma/client';
import type { TonoDeEstado } from '@/lib/estados';
import type { ConfiguracionDeListado, ParametrosDeListado } from '@/lib/listados';
import { textoDelPlazo, type UnidadDePlazo } from '@/lib/niveles-de-servicio';
import { NIVELES, NIVELES_DE_TICKET, type NivelDeTicket } from '@/lib/tickets';
import { db } from '@/server/db';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { tieneAlcanceNacional } from '@/server/permisos/verificar';

/**
 * Lecturas de la tabla de niveles de servicio y de los feriados para su administración (K.8, K.10 a
 * K.13; RN-116, RN-117). Exigen `admin.parametros` con alcance nacional, como los parámetros. Quien
 * calcula un vencimiento no pasa por aquí: lo hace src/server/servicios/niveles-de-servicio.ts.
 */

const PERMISO = 'admin.parametros';

function puedeAdministrar(usuario: ContextoDeUsuario): boolean {
  return tieneAlcanceNacional(usuario, PERMISO);
}

function esNivel(nivel: string): nivel is NivelDeTicket {
  return (NIVELES_DE_TICKET as readonly string[]).includes(nivel);
}

// Tabla de niveles (`/administracion/niveles-de-servicio`)

export type FilaDeNivelDeServicio = {
  nivel: NivelDeTicket;
  nombre: string;
  tono: TonoDeEstado;
  /** Para qué es el nivel, como lo ve quien registra un ticket. */
  definicion: string;
  /** «4 horas hábiles». */
  respuesta: string;
  solucion: string;
  actualizadoEn: Date | null;
  actualizadoPor: string | null;
};

const COLUMNAS_DEL_NIVEL = {
  nivel: true,
  respuestaCantidad: true,
  respuestaUnidad: true,
  solucionCantidad: true,
  solucionUnidad: true,
  version: true,
  actualizadoEn: true,
  actualizadoPor: { select: { name: true } },
} as const satisfies Prisma.SlaNivelSelect;

type NivelLeido = Prisma.SlaNivelGetPayload<{ select: typeof COLUMNAS_DEL_NIVEL }>;

function filaDelNivel(fila: NivelLeido): FilaDeNivelDeServicio {
  return {
    nivel: fila.nivel,
    nombre: NIVELES[fila.nivel].nombre,
    tono: NIVELES[fila.nivel].tono,
    definicion: NIVELES[fila.nivel].definicion,
    respuesta: textoDelPlazo({ cantidad: fila.respuestaCantidad, unidad: fila.respuestaUnidad }),
    solucion: textoDelPlazo({ cantidad: fila.solucionCantidad, unidad: fila.solucionUnidad }),
    actualizadoEn: fila.actualizadoEn,
    actualizadoPor: fila.actualizadoPor?.name ?? null,
  };
}

/** Los cuatro niveles, de Crítico a Bajo (K.10 a K.13). Vacío si el usuario no los administra. */
export async function listarNivelesDeServicio(
  usuario: ContextoDeUsuario,
): Promise<FilaDeNivelDeServicio[]> {
  if (!puedeAdministrar(usuario)) return [];
  const filas = await db.slaNivel.findMany({
    orderBy: { nivel: 'asc' },
    select: COLUMNAS_DEL_NIVEL,
  });
  return filas.map(filaDelNivel);
}

export type DetalleDeNivelDeServicio = FilaDeNivelDeServicio & {
  version: number;
  /** Los plazos como los muestra el formulario. */
  formulario: {
    respuestaCantidad: number;
    respuestaUnidad: UnidadDePlazo;
    solucionCantidad: number;
    solucionUnidad: UnidadDePlazo;
  };
};

/** Un nivel de la tabla, o null si no existe o el usuario no administra los niveles. */
export async function obtenerNivelDeServicio(
  usuario: ContextoDeUsuario,
  nivel: string,
): Promise<DetalleDeNivelDeServicio | null> {
  if (!puedeAdministrar(usuario) || !esNivel(nivel)) return null;
  const fila = await db.slaNivel.findUnique({ where: { nivel }, select: COLUMNAS_DEL_NIVEL });
  if (!fila) return null;
  return {
    ...filaDelNivel(fila),
    version: fila.version,
    formulario: {
      respuestaCantidad: fila.respuestaCantidad,
      respuestaUnidad: fila.respuestaUnidad,
      solucionCantidad: fila.solucionCantidad,
      solucionUnidad: fila.solucionUnidad,
    },
  };
}

// Feriados (`/administracion/feriados`)

export const LISTADO_DE_FERIADOS = {
  ordenes: ['fecha', 'nombre'],
  ordenPorDefecto: 'fecha',
  filtros: {
    /** Un año de cuatro cifras. */
    anio: 'texto',
    estado: ['activos', 'desactivados'],
  },
} as const satisfies ConfiguracionDeListado<string, string>;

export type OrdenDeFeriados = (typeof LISTADO_DE_FERIADOS.ordenes)[number];
export type ParametrosDeFeriados = ParametrosDeListado<
  OrdenDeFeriados,
  keyof typeof LISTADO_DE_FERIADOS.filtros
>;

export type FilaDeFeriado = {
  id: string;
  /** El día, como lo guarda la columna de fecha: medianoche UTC. */
  fecha: Date;
  nombre: string;
  activo: boolean;
};

const COLUMNAS_DEL_FERIADO = {
  id: true,
  fecha: true,
  nombre: true,
  activo: true,
} as const satisfies Prisma.FeriadoSelect;

/** El año del filtro, si es un año de cuatro cifras entre 2000 y 2100. */
function anioDelFiltro(texto: string | undefined): number | null {
  if (!texto || !/^\d{4}$/.test(texto)) return null;
  const anio = Number(texto);
  return anio >= 2000 && anio <= 2100 ? anio : null;
}

/**
 * Feriados que no cuentan en los plazos (RN-117), con búsqueda por nombre y filtros por año y
 * estado, paginados en el servidor. Vacío si el usuario no los administra.
 */
export async function listarFeriados(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeFeriados,
): Promise<{ filas: FilaDeFeriado[]; total: number }> {
  if (!puedeAdministrar(usuario)) return { filas: [], total: 0 };
  const { busqueda, filtros } = parametros;
  const anio = anioDelFiltro(filtros.anio);
  const where: Prisma.FeriadoWhereInput = {
    AND: [
      busqueda.trim() ? { nombre: { contains: busqueda.trim(), mode: 'insensitive' } } : {},
      anio
        ? {
            fecha: {
              gte: new Date(Date.UTC(anio, 0, 1)),
              lt: new Date(Date.UTC(anio + 1, 0, 1)),
            },
          }
        : {},
      filtros.estado ? { activo: filtros.estado === 'activos' } : {},
    ],
  };
  const [total, filas] = await Promise.all([
    db.feriado.count({ where }),
    db.feriado.findMany({
      where,
      orderBy: [{ [parametros.orden]: parametros.direccion }, { fecha: 'asc' }],
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: COLUMNAS_DEL_FERIADO,
    }),
  ]);
  return { filas, total };
}

/** Los años que tienen feriados, del más reciente al más antiguo, para el filtro «Año». */
export async function aniosDeLosFeriados(usuario: ContextoDeUsuario): Promise<number[]> {
  if (!puedeAdministrar(usuario)) return [];
  // Unas decenas de filas por año: se leen las fechas y se toman sus años.
  const filas = await db.feriado.findMany({ select: { fecha: true }, orderBy: { fecha: 'desc' } });
  return [...new Set(filas.map(({ fecha }) => fecha.getUTCFullYear()))];
}

export type DetalleDeFeriado = FilaDeFeriado & {
  version: number;
  creadoEn: Date;
  actualizadoEn: Date | null;
};

/** Un feriado, o null si no existe o el usuario no administra los feriados. */
export async function obtenerFeriado(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<DetalleDeFeriado | null> {
  if (!puedeAdministrar(usuario) || !z.uuid().safeParse(id).success) return null;
  return db.feriado.findUnique({
    where: { id },
    select: { ...COLUMNAS_DEL_FERIADO, version: true, creadoEn: true, actualizadoEn: true },
  });
}

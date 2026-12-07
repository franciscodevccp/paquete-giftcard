import { z } from 'zod';

import type { Prisma } from '@/generated/prisma/client';
import type { ConfiguracionDeListado, ParametrosDeListado } from '@/lib/listados';
import {
  CATALOGOS,
  definicionDeCatalogo,
  PASO_DE_ORDEN,
  type ClaveDeCatalogo,
} from '@/server/configuracion/catalogos';
import { db } from '@/server/db';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { exigirPermiso, tieneAlcanceNacional } from '@/server/permisos/verificar';

import { etiquetasDeEstados } from './estados';

/**
 * Lecturas de los catálogos y sus valores (L.4; docs/04-modelo-de-datos.md, sección 10). Las
 * pantallas de administración exigen `admin.catalogos` con alcance nacional; sin él, no hay
 * catálogos. `opcionesDeCatalogo` la usan las pantallas que ofrecen los valores: recibe el usuario y
 * el permiso de esa pantalla, y lo comprueba (docs/03-roles-y-permisos.md, «Reglas de alcance»).
 */

const PERMISO = 'admin.catalogos';

/** El identificador llega desde la URL: si no es un UUID, el registro no existe. */
function esIdentificador(id: string): boolean {
  return z.uuid().safeParse(id).success;
}

function puedeAdministrar(usuario: ContextoDeUsuario): boolean {
  return tieneAlcanceNacional(usuario, PERMISO);
}

/** Posición de un catálogo en la definición del código; los que ya no define van al final. */
function posicionDe(clave: string): number {
  const posicion = CATALOGOS.findIndex((catalogo) => catalogo.clave === clave);
  return posicion === -1 ? CATALOGOS.length : posicion;
}

/** Estado de la tarjeta de un subestado, guardado en `datos`. */
function estadoDe(datos: Prisma.JsonValue): string | null {
  if (datos === null || typeof datos !== 'object' || Array.isArray(datos)) return null;
  const { estado } = datos as Record<string, unknown>;
  return typeof estado === 'string' ? estado : null;
}

export type FilaDeCatalogo = {
  id: string;
  clave: string;
  nombre: string;
  descripcion: string;
  activos: number;
  total: number;
};

/** Los catálogos, en el orden del código, con cuántos valores tiene cada uno. Es una lista cerrada. */
export async function listarCatalogos(usuario: ContextoDeUsuario): Promise<FilaDeCatalogo[]> {
  if (!puedeAdministrar(usuario)) return [];
  const [catalogos, conteos] = await Promise.all([
    db.catalogo.findMany({ select: { id: true, clave: true, nombre: true, descripcion: true } }),
    db.itemCatalogo.groupBy({ by: ['catalogoId', 'activo'], _count: { _all: true } }),
  ]);
  const activos = new Map<string, number>();
  const totales = new Map<string, number>();
  for (const { catalogoId, activo, _count } of conteos) {
    totales.set(catalogoId, (totales.get(catalogoId) ?? 0) + _count._all);
    if (activo) activos.set(catalogoId, _count._all);
  }
  return catalogos
    .sort((a, b) => posicionDe(a.clave) - posicionDe(b.clave) || a.nombre.localeCompare(b.nombre))
    .map((catalogo) => ({
      ...catalogo,
      activos: activos.get(catalogo.id) ?? 0,
      total: totales.get(catalogo.id) ?? 0,
    }));
}

export type DetalleDeCatalogo = {
  id: string;
  clave: string;
  nombre: string;
  descripcion: string;
  /** Sus valores pertenecen a un estado de la tarjeta (los subestados). */
  porEstadoDeTarjeta: boolean;
};

/** Un catálogo, o null si no existe o el usuario no lo administra. */
export async function obtenerCatalogo(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<DetalleDeCatalogo | null> {
  if (!puedeAdministrar(usuario) || !esIdentificador(id)) return null;
  const catalogo = await db.catalogo.findUnique({
    where: { id },
    select: { id: true, clave: true, nombre: true, descripcion: true },
  });
  if (!catalogo) return null;
  return {
    ...catalogo,
    porEstadoDeTarjeta: definicionDeCatalogo(catalogo.clave)?.porEstadoDeTarjeta === true,
  };
}

/**
 * Siguiente orden libre para un valor nuevo: después del último, de diez en diez. Null si el usuario
 * no administra los catálogos.
 */
export async function siguienteOrden(
  usuario: ContextoDeUsuario,
  catalogoId: string,
): Promise<number | null> {
  if (!puedeAdministrar(usuario) || !esIdentificador(catalogoId)) return null;
  const { _max } = await db.itemCatalogo.aggregate({
    where: { catalogoId },
    _max: { orden: true },
  });
  return Math.min(
    999,
    Math.floor((_max.orden ?? 0) / PASO_DE_ORDEN) * PASO_DE_ORDEN + PASO_DE_ORDEN,
  );
}

export const LISTADO_DE_VALORES = {
  ordenes: ['orden', 'nombre', 'codigo'],
  ordenPorDefecto: 'orden',
  filtros: { estado: ['activos', 'desactivados'] },
} as const satisfies ConfiguracionDeListado<string, string>;

export type OrdenDeValores = (typeof LISTADO_DE_VALORES.ordenes)[number];
export type FiltroDeValores = keyof typeof LISTADO_DE_VALORES.filtros;

export type FilaDeValor = {
  id: string;
  codigo: string;
  nombre: string;
  orden: number;
  activo: boolean;
  esSistema: boolean;
  /** En los subestados, la etiqueta del estado de la tarjeta. */
  estado: string | null;
};

/** Valores de un catálogo, paginados en el servidor. */
export async function listarValoresDeCatalogo(
  usuario: ContextoDeUsuario,
  catalogoId: string,
  parametros: ParametrosDeListado<OrdenDeValores, FiltroDeValores>,
): Promise<{ filas: FilaDeValor[]; total: number }> {
  if (!puedeAdministrar(usuario) || !esIdentificador(catalogoId)) return { filas: [], total: 0 };
  const { busqueda, filtros } = parametros;
  const where: Prisma.ItemCatalogoWhereInput = {
    AND: [
      { catalogoId },
      busqueda
        ? {
            OR: [
              { codigo: { contains: busqueda, mode: 'insensitive' } },
              { nombre: { contains: busqueda, mode: 'insensitive' } },
            ],
          }
        : {},
      filtros.estado ? { activo: filtros.estado === 'activos' } : {},
    ],
  };
  const [total, valores, etiquetas] = await Promise.all([
    db.itemCatalogo.count({ where }),
    db.itemCatalogo.findMany({
      where,
      orderBy: [{ [parametros.orden]: parametros.direccion }, { nombre: 'asc' }],
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: {
        id: true,
        codigo: true,
        nombre: true,
        orden: true,
        activo: true,
        esSistema: true,
        datos: true,
      },
    }),
    etiquetasDeEstados(usuario, PERMISO, 'TARJETA'),
  ]);
  return {
    total,
    filas: valores.map(({ datos, ...valor }) => {
      const estado = estadoDe(datos);
      return { ...valor, estado: estado ? (etiquetas.get(estado)?.etiqueta ?? estado) : null };
    }),
  };
}

export type DetalleDeValor = FilaDeValor & {
  version: number;
  creadoEn: Date;
  creadoPor: string | null;
  catalogo: { id: string; clave: string; nombre: string };
};

/** Un valor de catálogo, o null si no existe o el usuario no administra los catálogos. */
export async function obtenerValorDeCatalogo(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<DetalleDeValor | null> {
  if (!puedeAdministrar(usuario) || !esIdentificador(id)) return null;
  const valor = await db.itemCatalogo.findUnique({
    where: { id },
    select: {
      id: true,
      codigo: true,
      nombre: true,
      orden: true,
      activo: true,
      esSistema: true,
      datos: true,
      version: true,
      creadoEn: true,
      creadoPor: { select: { name: true } },
      catalogo: { select: { id: true, clave: true, nombre: true } },
    },
  });
  if (!valor) return null;
  const { datos, creadoPor, ...resto } = valor;
  const estado = estadoDe(datos);
  const etiquetas = estado ? await etiquetasDeEstados(usuario, PERMISO, 'TARJETA') : null;
  return {
    ...resto,
    creadoPor: creadoPor?.name ?? null,
    estado: estado ? (etiquetas?.get(estado)?.etiqueta ?? estado) : null,
  };
}

export type OpcionDeCatalogo = { valor: string; etiqueta: string };

/**
 * Valores que se ofrecen al llenar un registro, con el permiso de la pantalla que los ofrece: los
 * activos, en su orden. Un registro antiguo conserva su valor aunque esté desactivado: al editarlo,
 * se pasa en `conservar` y se ofrece también, marcado como desactivado.
 */
export async function opcionesDeCatalogo(
  usuario: ContextoDeUsuario,
  permiso: ClaveDePermiso,
  clave: ClaveDeCatalogo,
  conservar?: string | null,
): Promise<OpcionDeCatalogo[]> {
  exigirPermiso(usuario, permiso);
  const valores = await db.itemCatalogo.findMany({
    where: {
      catalogo: { clave },
      OR: [
        { activo: true },
        ...(conservar && esIdentificador(conservar) ? [{ id: conservar }] : []),
      ],
    },
    orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
    select: { id: true, nombre: true, activo: true },
  });
  return valores.map(({ id, nombre, activo }) => ({
    valor: id,
    etiqueta: activo ? nombre : `${nombre} (desactivado)`,
  }));
}

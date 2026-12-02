import { z } from 'zod';

import type { Prisma, TipoUnidad } from '@/generated/prisma/client';
import type { ConfiguracionDeListado, ParametrosDeListado } from '@/lib/listados';
import { CODIGOS_DE_REGION } from '@/lib/regiones';
import { nivelEnElArbol, TIPOS_DE_UNIDAD } from '@/lib/unidades';
import { db } from '@/server/db';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { estaEnAlcance, unidadesEnAlcance } from '@/server/permisos/verificar';

/**
 * Lecturas de unidades organizacionales y centros de responsabilidad para las pantallas. Cada una
 * aplica el alcance del usuario dentro de la consulta (docs/03-roles-y-permisos.md).
 */

const PERMISO = 'admin.unidades';

/** El identificador llega desde la URL: si no es un UUID, el registro no existe. */
function esIdentificador(id: string): boolean {
  return z.uuid().safeParse(id).success;
}

export const LISTADO_DE_UNIDADES = {
  ordenes: ['arbol', 'nombre', 'codigo'],
  ordenPorDefecto: 'arbol',
  filtros: {
    tipo: TIPOS_DE_UNIDAD,
    region: CODIGOS_DE_REGION,
    estado: ['activas', 'desactivadas'],
  },
} as const satisfies ConfiguracionDeListado<string, string>;

export type OrdenDeUnidades = (typeof LISTADO_DE_UNIDADES.ordenes)[number];
export type FiltroDeUnidades = keyof typeof LISTADO_DE_UNIDADES.filtros;

export type FilaDeUnidad = {
  id: string;
  tipo: TipoUnidad;
  codigo: string;
  nombre: string;
  regionCodigo: string | null;
  activa: boolean;
  version: number;
  nivel: number;
  superior: { codigo: string; nombre: string } | null;
  centrosActivos: number;
};

export async function listarUnidades(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeListado<OrdenDeUnidades, FiltroDeUnidades>,
): Promise<{ filas: FilaDeUnidad[]; total: number }> {
  const { busqueda, filtros } = parametros;
  const where: Prisma.UnidadOrganizacionalWhereInput = {
    AND: [
      unidadesEnAlcance(usuario, PERMISO),
      busqueda
        ? {
            OR: [
              { nombre: { contains: busqueda, mode: 'insensitive' } },
              { codigo: { contains: busqueda, mode: 'insensitive' } },
            ],
          }
        : {},
      filtros.tipo ? { tipo: filtros.tipo as TipoUnidad } : {},
      filtros.region ? { regionCodigo: filtros.region } : {},
      filtros.estado ? { activa: filtros.estado === 'activas' } : {},
    ],
  };
  const orderBy: Prisma.UnidadOrganizacionalOrderByWithRelationInput =
    parametros.orden === 'nombre'
      ? { nombre: parametros.direccion }
      : parametros.orden === 'codigo'
        ? { codigo: parametros.direccion }
        : { ruta: parametros.direccion };

  const [total, unidades] = await Promise.all([
    db.unidadOrganizacional.count({ where }),
    db.unidadOrganizacional.findMany({
      where,
      orderBy,
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: {
        id: true,
        tipo: true,
        codigo: true,
        nombre: true,
        regionCodigo: true,
        activa: true,
        version: true,
        ruta: true,
        padre: { select: { codigo: true, nombre: true } },
        _count: { select: { centros: { where: { activo: true } } } },
      },
    }),
  ]);

  return {
    total,
    filas: unidades.map(({ ruta, padre, _count, ...unidad }) => ({
      ...unidad,
      nivel: nivelEnElArbol(ruta),
      superior: padre,
      centrosActivos: _count.centros,
    })),
  };
}

export type DetalleDeUnidad = FilaDeUnidad & { ruta: string };

/** Una unidad dentro del alcance, o null: la pantalla responde «No encontramos lo que busca». */
export async function obtenerUnidad(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<DetalleDeUnidad | null> {
  if (!esIdentificador(id)) return null;
  const unidad = await db.unidadOrganizacional.findFirst({
    where: { AND: [{ id }, unidadesEnAlcance(usuario, PERMISO)] },
    include: {
      padre: { select: { codigo: true, nombre: true } },
      _count: { select: { centros: { where: { activo: true } } } },
    },
  });
  if (!unidad) return null;
  return {
    id: unidad.id,
    tipo: unidad.tipo,
    codigo: unidad.codigo,
    nombre: unidad.nombre,
    regionCodigo: unidad.regionCodigo,
    activa: unidad.activa,
    version: unidad.version,
    nivel: nivelEnElArbol(unidad.ruta),
    superior: unidad.padre,
    centrosActivos: unidad._count.centros,
    ruta: unidad.ruta,
  };
}

export type UnidadAsignable = {
  id: string;
  tipo: TipoUnidad;
  codigo: string;
  nombre: string;
  nivel: number;
};

/**
 * Unidades activas dentro del alcance de `permiso`, en orden de árbol: las que se pueden elegir al
 * asignar usuarios, roles, centros o tarjetas.
 */
export async function unidadesAsignables(
  usuario: ContextoDeUsuario,
  permiso: ClaveDePermiso = PERMISO,
): Promise<UnidadAsignable[]> {
  const unidades = await db.unidadOrganizacional.findMany({
    where: { AND: [{ activa: true }, unidadesEnAlcance(usuario, permiso)] },
    orderBy: { ruta: 'asc' },
    select: { id: true, tipo: true, codigo: true, nombre: true, ruta: true },
  });
  return unidades.map(({ ruta, ...unidad }) => ({ ...unidad, nivel: nivelEnElArbol(ruta) }));
}

export const LISTADO_DE_CENTROS = {
  ordenes: ['codigo', 'nombre', 'unidad'],
  ordenPorDefecto: 'codigo',
  filtros: { estado: ['activos', 'desactivados'] },
} as const satisfies ConfiguracionDeListado<string, string>;

export type OrdenDeCentros = (typeof LISTADO_DE_CENTROS.ordenes)[number];
export type FiltroDeCentros = keyof typeof LISTADO_DE_CENTROS.filtros;

export type FilaDeCentro = {
  id: string;
  codigo: string;
  nombre: string;
  activo: boolean;
  version: number;
  unidad: { id: string; codigo: string; nombre: string; activa: boolean };
};

export async function listarCentros(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeListado<OrdenDeCentros, FiltroDeCentros>,
): Promise<{ filas: FilaDeCentro[]; total: number }> {
  const { busqueda, filtros } = parametros;
  const where: Prisma.CentroResponsabilidadWhereInput = {
    AND: [
      { unidad: unidadesEnAlcance(usuario, PERMISO) },
      busqueda
        ? {
            OR: [
              { nombre: { contains: busqueda, mode: 'insensitive' } },
              { codigo: { contains: busqueda, mode: 'insensitive' } },
              { unidad: { nombre: { contains: busqueda, mode: 'insensitive' } } },
            ],
          }
        : {},
      filtros.estado ? { activo: filtros.estado === 'activos' } : {},
    ],
  };
  const orderBy: Prisma.CentroResponsabilidadOrderByWithRelationInput =
    parametros.orden === 'nombre'
      ? { nombre: parametros.direccion }
      : parametros.orden === 'unidad'
        ? { unidad: { nombre: parametros.direccion } }
        : { codigo: parametros.direccion };

  const [total, filas] = await Promise.all([
    db.centroResponsabilidad.count({ where }),
    db.centroResponsabilidad.findMany({
      where,
      orderBy,
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: {
        id: true,
        codigo: true,
        nombre: true,
        activo: true,
        version: true,
        unidad: { select: { id: true, codigo: true, nombre: true, activa: true } },
      },
    }),
  ]);
  return { filas, total };
}

/** Un centro dentro del alcance, o null. */
export async function obtenerCentro(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<FilaDeCentro | null> {
  if (!esIdentificador(id)) return null;
  const centro = await db.centroResponsabilidad.findUnique({
    where: { id },
    select: {
      id: true,
      codigo: true,
      nombre: true,
      activo: true,
      version: true,
      unidad: { select: { id: true, codigo: true, nombre: true, activa: true, ruta: true } },
    },
  });
  if (!centro || !estaEnAlcance(usuario, PERMISO, centro.unidad.ruta)) return null;
  const { unidad } = centro;
  return {
    ...centro,
    unidad: { id: unidad.id, codigo: unidad.codigo, nombre: unidad.nombre, activa: unidad.activa },
  };
}

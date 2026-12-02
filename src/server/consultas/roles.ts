import { z } from 'zod';

import type { Prisma } from '@/generated/prisma/client';
import type { ConfiguracionDeListado, ParametrosDeListado } from '@/lib/listados';
import { db } from '@/server/db';
import { CLAVES_DE_PERMISO, type ClaveDePermiso } from '@/server/permisos/catalogo';
import { vigentesEn, type ContextoDeUsuario } from '@/server/permisos/contexto';
import { tieneAlcanceNacional, unidadesEnAlcance } from '@/server/permisos/verificar';

/**
 * Lecturas de roles y de sus asignaciones para las pantallas (B.1, B.2, L.2). Los roles valen para
 * toda la institución: los ve quien tiene `admin.roles` con alcance nacional. Las asignaciones se
 * filtran por el alcance de `admin.usuarios` (docs/03-roles-y-permisos.md, «Reglas de alcance»).
 */

/** El identificador llega desde la URL: si no es un UUID, el registro no existe. */
function esIdentificador(id: string): boolean {
  return z.uuid().safeParse(id).success;
}

/** Sin `admin.roles` de alcance nacional no se ve ningún rol. */
function rolesVisibles(usuario: ContextoDeUsuario): Prisma.RolWhereInput {
  return tieneAlcanceNacional(usuario, 'admin.roles') ? {} : { id: { in: [] } };
}

export const LISTADO_DE_ROLES = {
  ordenes: ['nombre'],
  ordenPorDefecto: 'nombre',
  filtros: {
    tipo: ['sistema', 'propios'],
    estado: ['activos', 'desactivados'],
  },
} as const satisfies ConfiguracionDeListado<string, string>;

export type OrdenDeRoles = (typeof LISTADO_DE_ROLES.ordenes)[number];
export type FiltroDeRoles = keyof typeof LISTADO_DE_ROLES.filtros;

export type FilaDeRol = {
  id: string;
  nombre: string;
  descripcion: string;
  esSistema: boolean;
  activo: boolean;
  permisos: number;
  /** Usuarios distintos con el rol vigente. */
  usuarios: number;
};

/** Cuántos usuarios distintos tienen vigente cada rol. */
async function usuariosPorRol(ids: string[], ahora: Date): Promise<Map<string, number>> {
  const conteo = new Map<string, number>();
  if (ids.length === 0) return conteo;
  const pares = await db.usuarioRol.groupBy({
    by: ['rolId', 'usuarioId'],
    where: { AND: [{ rolId: { in: ids } }, vigentesEn(ahora)] },
  });
  for (const { rolId } of pares) conteo.set(rolId, (conteo.get(rolId) ?? 0) + 1);
  return conteo;
}

export async function listarRoles(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeListado<OrdenDeRoles, FiltroDeRoles>,
  ahora = new Date(),
): Promise<{ filas: FilaDeRol[]; total: number }> {
  const { busqueda, filtros } = parametros;
  const where: Prisma.RolWhereInput = {
    AND: [
      rolesVisibles(usuario),
      busqueda ? { nombre: { contains: busqueda, mode: 'insensitive' } } : {},
      filtros.tipo ? { esSistema: filtros.tipo === 'sistema' } : {},
      filtros.estado ? { activo: filtros.estado === 'activos' } : {},
    ],
  };
  const [total, roles] = await Promise.all([
    db.rol.count({ where }),
    db.rol.findMany({
      where,
      orderBy: { nombre: parametros.direccion },
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: {
        id: true,
        nombre: true,
        descripcion: true,
        esSistema: true,
        activo: true,
        _count: { select: { permisos: true } },
      },
    }),
  ]);
  const usuarios = await usuariosPorRol(
    roles.map((rol) => rol.id),
    ahora,
  );
  return {
    total,
    filas: roles.map(({ _count, ...rol }) => ({
      ...rol,
      permisos: _count.permisos,
      usuarios: usuarios.get(rol.id) ?? 0,
    })),
  };
}

export type DetalleDeRol = {
  id: string;
  nombre: string;
  descripcion: string;
  esSistema: boolean;
  activo: boolean;
  version: number;
  /** Claves marcadas, en el orden del catálogo. */
  permisos: ClaveDePermiso[];
  /** El usuario tiene este rol vigente: no puede cambiarlo (segregación de funciones, regla 3). */
  loTieneUsted: boolean;
};

/** Un rol, o null si no existe o el usuario no tiene `admin.roles` con alcance nacional. */
export async function obtenerRol(
  usuario: ContextoDeUsuario,
  id: string,
  ahora = new Date(),
): Promise<DetalleDeRol | null> {
  if (!esIdentificador(id)) return null;
  const rol = await db.rol.findFirst({
    where: { AND: [{ id }, rolesVisibles(usuario)] },
    select: {
      id: true,
      nombre: true,
      descripcion: true,
      esSistema: true,
      activo: true,
      version: true,
      permisos: { select: { permiso: { select: { clave: true } } } },
    },
  });
  if (!rol) return null;
  const propias = await db.usuarioRol.count({
    where: { AND: [{ rolId: rol.id, usuarioId: usuario.id }, vigentesEn(ahora)] },
  });
  const marcadas = new Set<string>(rol.permisos.map(({ permiso }) => permiso.clave));
  return {
    ...rol,
    permisos: CLAVES_DE_PERMISO.filter((clave) => marcadas.has(clave)),
    loTieneUsted: propias > 0,
  };
}

export const LISTADO_DE_ASIGNACIONES = {
  ordenes: ['usuario', 'unidad', 'desde'],
  ordenPorDefecto: 'usuario',
} as const satisfies ConfiguracionDeListado<string, never>;

export type OrdenDeAsignaciones = (typeof LISTADO_DE_ASIGNACIONES.ordenes)[number];

export type FilaDeAsignacion = {
  id: string;
  vigenteDesde: Date;
  usuario: { id: string; nombre: string; correo: string };
  unidad: { codigo: string; nombre: string };
};

/**
 * Usuarios con el rol vigente, solo en las unidades del alcance de `admin.usuarios`. Se busca por
 * nombre o correo del usuario.
 */
export async function listarAsignacionesDeRol(
  usuario: ContextoDeUsuario,
  rolId: string,
  parametros: ParametrosDeListado<OrdenDeAsignaciones, never>,
  ahora = new Date(),
): Promise<{ filas: FilaDeAsignacion[]; total: number }> {
  const { busqueda } = parametros;
  const where: Prisma.UsuarioRolWhereInput = {
    AND: [
      { rolId },
      vigentesEn(ahora),
      { unidad: unidadesEnAlcance(usuario, 'admin.usuarios') },
      busqueda
        ? {
            usuario: {
              OR: [
                { name: { contains: busqueda, mode: 'insensitive' } },
                { email: { contains: busqueda, mode: 'insensitive' } },
              ],
            },
          }
        : {},
    ],
  };
  const orderBy: Prisma.UsuarioRolOrderByWithRelationInput =
    parametros.orden === 'unidad'
      ? { unidad: { nombre: parametros.direccion } }
      : parametros.orden === 'desde'
        ? { vigenteDesde: parametros.direccion }
        : { usuario: { name: parametros.direccion } };

  const [total, asignaciones] = await Promise.all([
    db.usuarioRol.count({ where }),
    db.usuarioRol.findMany({
      where,
      orderBy: [orderBy, { id: 'asc' }],
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: {
        id: true,
        vigenteDesde: true,
        usuario: { select: { id: true, name: true, email: true } },
        unidad: { select: { codigo: true, nombre: true } },
      },
    }),
  ]);
  return {
    total,
    filas: asignaciones.map(({ usuario: { id, name, email }, ...asignacion }) => ({
      ...asignacion,
      usuario: { id, nombre: name, correo: email },
    })),
  };
}

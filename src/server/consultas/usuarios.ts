import { cache } from 'react';
import { z } from 'zod';

import type { Prisma } from '@/generated/prisma/client';
import type { ConfiguracionDeListado, ParametrosDeListado } from '@/lib/listados';
import { describirNavegador, estaBloqueado, type EstadoDeUsuario } from '@/lib/usuarios';
import { db } from '@/server/db';
import { leerParametrosDeSeguridad } from '@/server/parametros';
import { vigentesEn, type ContextoDeUsuario } from '@/server/permisos/contexto';
import {
  estaEnAlcance,
  tieneAlcanceNacional,
  unidadesEnAlcance,
} from '@/server/permisos/verificar';
import { condicionDeSesionVencida } from '@/server/servicios/sesiones';

/**
 * Lecturas de usuarios para las pantallas (B.1, B.3, B.8, J.9). Un usuario se ve dentro del alcance
 * de `admin.usuarios` sobre su unidad principal (docs/03-roles-y-permisos.md, «Reglas de alcance»):
 * el filtro va en la consulta.
 */

const PERMISO = 'admin.usuarios';

/** Claves de los permisos de administración: un rol que da alguno exige `admin.roles` nacional. */
const DE_ADMINISTRACION: Prisma.RolPermisoWhereInput = {
  permiso: { clave: { startsWith: 'admin.' } },
};

/** El identificador llega desde la URL: si no es un UUID, el registro no existe. */
function esIdentificador(id: string): boolean {
  return z.uuid().safeParse(id).success;
}

function usuariosEnAlcance(usuario: ContextoDeUsuario): Prisma.UserWhereInput {
  return { unidadPrincipal: unidadesEnAlcance(usuario, PERMISO) };
}

export const LISTADO_DE_USUARIOS = {
  ordenes: ['nombre', 'correo', 'unidad', 'ultimoAcceso'],
  ordenPorDefecto: 'nombre',
  filtros: { estado: ['activos', 'bloqueados', 'desactivados'] },
} as const satisfies ConfiguracionDeListado<string, string>;

export type OrdenDeUsuarios = (typeof LISTADO_DE_USUARIOS.ordenes)[number];
export type FiltroDeUsuarios = keyof typeof LISTADO_DE_USUARIOS.filtros;

export type FilaDeUsuario = {
  id: string;
  nombre: string;
  correo: string;
  cargo: string | null;
  estado: EstadoDeUsuario;
  /** Bloqueado a mano o, por ahora, por intentos fallidos. */
  bloqueado: boolean;
  esCuentaDemo: boolean;
  ultimoAccesoEn: Date | null;
  unidad: { codigo: string; nombre: string };
  /** Nombres de sus roles vigentes, sin repetir. */
  roles: string[];
};

function filtroDeEstado(estado: string | undefined, ahora: Date): Prisma.UserWhereInput {
  if (estado === 'desactivados') return { estado: 'INACTIVO' };
  if (estado === 'bloqueados') {
    return { OR: [{ estado: 'BLOQUEADO' }, { estado: 'ACTIVO', bloqueadoHasta: { gt: ahora } }] };
  }
  if (estado === 'activos') {
    return {
      estado: 'ACTIVO',
      OR: [{ bloqueadoHasta: null }, { bloqueadoHasta: { lte: ahora } }],
    };
  }
  return {};
}

/** Listado de usuarios del alcance, con búsqueda por nombre, correo o cargo. */
export async function listarUsuarios(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeListado<OrdenDeUsuarios, FiltroDeUsuarios>,
  ahora = new Date(),
): Promise<{ filas: FilaDeUsuario[]; total: number }> {
  const { busqueda, filtros, direccion } = parametros;
  const where: Prisma.UserWhereInput = {
    AND: [
      usuariosEnAlcance(usuario),
      busqueda
        ? {
            OR: [
              { name: { contains: busqueda, mode: 'insensitive' } },
              { email: { contains: busqueda, mode: 'insensitive' } },
              { cargo: { contains: busqueda, mode: 'insensitive' } },
            ],
          }
        : {},
      filtroDeEstado(filtros.estado, ahora),
    ],
  };
  const orderBy: Prisma.UserOrderByWithRelationInput[] =
    parametros.orden === 'correo'
      ? [{ email: direccion }]
      : parametros.orden === 'unidad'
        ? [{ unidadPrincipal: { nombre: direccion } }, { name: 'asc' }]
        : parametros.orden === 'ultimoAcceso'
          ? [{ ultimoAccesoEn: { sort: direccion, nulls: 'last' } }, { name: 'asc' }]
          : [{ name: direccion }, { email: 'asc' }];

  const [total, usuarios] = await Promise.all([
    db.user.count({ where }),
    db.user.findMany({
      where,
      orderBy,
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: {
        id: true,
        name: true,
        email: true,
        cargo: true,
        estado: true,
        bloqueadoHasta: true,
        esCuentaDemo: true,
        ultimoAccesoEn: true,
        unidadPrincipal: { select: { codigo: true, nombre: true } },
        roles: {
          where: vigentesEn(ahora),
          select: { rol: { select: { nombre: true } } },
        },
      },
    }),
  ]);

  const filas = usuarios.map((fila) => ({
    id: fila.id,
    nombre: fila.name,
    correo: fila.email,
    cargo: fila.cargo,
    estado: fila.estado as EstadoDeUsuario,
    bloqueado: estaBloqueado(fila, ahora),
    esCuentaDemo: fila.esCuentaDemo,
    ultimoAccesoEn: fila.ultimoAccesoEn,
    unidad: fila.unidadPrincipal,
    roles: [...new Set(fila.roles.map(({ rol }) => rol.nombre))].sort((a, b) =>
      a.localeCompare(b, 'es'),
    ),
  }));
  return { filas, total };
}

export type SesionAbierta = {
  id: string;
  inicio: Date;
  ultimaActividad: Date;
  ip: string | null;
  navegador: string;
};

/** Sesiones abiertas de un usuario: las que no vencieron por vida máxima ni por inactividad. */
async function sesionesAbiertas(usuarioId: string, ahora: Date): Promise<SesionAbierta[]> {
  const { sesionInactividadMinutos } = await leerParametrosDeSeguridad();
  const sesiones = await db.session.findMany({
    where: { userId: usuarioId, NOT: condicionDeSesionVencida(ahora, sesionInactividadMinutos) },
    orderBy: { updatedAt: 'desc' },
    select: { id: true, createdAt: true, updatedAt: true, ipAddress: true, userAgent: true },
  });
  return sesiones.map((sesion) => ({
    id: sesion.id,
    inicio: sesion.createdAt,
    ultimaActividad: sesion.updatedAt,
    ip: sesion.ipAddress,
    navegador: describirNavegador(sesion.userAgent),
  }));
}

export type RolDelUsuario = {
  /** Identificador de la asignación, para quitarla. */
  id: string;
  rol: string;
  unidad: { codigo: string; nombre: string };
  vigenteDesde: Date;
  /** Quien mira puede quitarlo: alcance sobre la unidad y, si es de administración, `admin.roles`. */
  puedeQuitar: boolean;
};

export type FichaDeUsuario = {
  id: string;
  nombre: string;
  correo: string;
  cargo: string | null;
  estado: EstadoDeUsuario;
  bloqueadoHasta: Date | null;
  bloqueado: boolean;
  debeCambiarClave: boolean;
  esCuentaDemo: boolean;
  version: number;
  ultimoAccesoEn: Date | null;
  creadoEn: Date;
  unidad: { id: string; codigo: string; nombre: string; activa: boolean };
  roles: RolDelUsuario[];
  sesiones: SesionAbierta[];
  /** La ficha es de quien la mira: no se bloquea, desbloquea, desactiva ni cambia sus roles. */
  esQuienMira: boolean;
};

/** Ficha de un usuario dentro del alcance, o null si no existe o está fuera de él. */
export async function obtenerUsuario(
  usuario: ContextoDeUsuario,
  id: string,
  ahora = new Date(),
): Promise<FichaDeUsuario | null> {
  if (!esIdentificador(id)) return null;
  const encontrado = await db.user.findFirst({
    where: { AND: [{ id }, usuariosEnAlcance(usuario)] },
    select: {
      id: true,
      name: true,
      email: true,
      cargo: true,
      estado: true,
      bloqueadoHasta: true,
      debeCambiarClave: true,
      esCuentaDemo: true,
      version: true,
      ultimoAccesoEn: true,
      createdAt: true,
      unidadPrincipal: { select: { id: true, codigo: true, nombre: true, activa: true } },
      roles: {
        where: vigentesEn(ahora),
        orderBy: { vigenteDesde: 'asc' },
        select: {
          id: true,
          vigenteDesde: true,
          unidad: { select: { codigo: true, nombre: true, ruta: true } },
          rol: {
            select: {
              nombre: true,
              _count: { select: { permisos: { where: DE_ADMINISTRACION } } },
            },
          },
        },
      },
    },
  });
  if (!encontrado) return null;

  const esQuienMira = encontrado.id === usuario.id;
  const administraRoles = tieneAlcanceNacional(usuario, 'admin.roles');
  return {
    id: encontrado.id,
    nombre: encontrado.name,
    correo: encontrado.email,
    cargo: encontrado.cargo,
    estado: encontrado.estado as EstadoDeUsuario,
    bloqueadoHasta: encontrado.bloqueadoHasta,
    bloqueado: estaBloqueado(encontrado, ahora),
    debeCambiarClave: encontrado.debeCambiarClave,
    esCuentaDemo: encontrado.esCuentaDemo,
    version: encontrado.version,
    ultimoAccesoEn: encontrado.ultimoAccesoEn,
    creadoEn: encontrado.createdAt,
    unidad: encontrado.unidadPrincipal,
    roles: encontrado.roles.map((asignacion) => ({
      id: asignacion.id,
      rol: asignacion.rol.nombre,
      unidad: { codigo: asignacion.unidad.codigo, nombre: asignacion.unidad.nombre },
      vigenteDesde: asignacion.vigenteDesde,
      puedeQuitar:
        !esQuienMira &&
        !encontrado.esCuentaDemo &&
        estaEnAlcance(usuario, PERMISO, asignacion.unidad.ruta) &&
        (asignacion.rol._count.permisos === 0 || administraRoles),
    })),
    sesiones: await sesionesAbiertas(encontrado.id, ahora),
    esQuienMira,
  };
}

/**
 * Roles activos que quien mira puede asignar: sin `admin.roles` nacional, quedan fuera los que dan
 * permisos de administración.
 */
export async function rolesAsignables(
  usuario: ContextoDeUsuario,
): Promise<{ id: string; nombre: string }[]> {
  return db.rol.findMany({
    where: {
      activo: true,
      ...(tieneAlcanceNacional(usuario, 'admin.roles')
        ? {}
        : { permisos: { none: DE_ADMINISTRACION } }),
    },
    orderBy: { nombre: 'asc' },
    select: { id: true, nombre: true },
  });
}

export type SesionPropia = SesionAbierta & { esLaActual: boolean };

/** Sesiones abiertas del usuario de la sesión, para Mi cuenta (B.3). */
export async function misSesiones(
  sesion: { sesionId: string; usuario: { id: string } },
  ahora = new Date(),
): Promise<SesionPropia[]> {
  const sesiones = await sesionesAbiertas(sesion.usuario.id, ahora);
  return sesiones.map((abierta) => ({ ...abierta, esLaActual: abierta.id === sesion.sesionId }));
}

/**
 * Datos de la cuenta propia para Mi cuenta y la barra superior. Se leen una vez por petición aunque
 * los pidan la estructura y la página.
 */
export const miCuenta = cache(async function miCuenta(usuarioId: string): Promise<{
  cargo: string | null;
  unidad: string;
  esCuentaDemo: boolean;
}> {
  const cuenta = await db.user.findUniqueOrThrow({
    where: { id: usuarioId },
    select: { cargo: true, esCuentaDemo: true, unidadPrincipal: { select: { nombre: true } } },
  });
  return {
    cargo: cuenta.cargo,
    unidad: cuenta.unidadPrincipal.nombre,
    esCuentaDemo: cuenta.esCuentaDemo,
  };
});

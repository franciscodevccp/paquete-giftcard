import { z } from 'zod';

import type { Prisma } from '@/generated/prisma/client';
import {
  etiquetaDeCuenta,
  etiquetaDeImputacion,
  etiquetaDeOrigen,
  etiquetaDeProveedor,
  TIPOS_DE_ORIGEN,
  type TipoDeOrigen,
} from '@/lib/catalogos-de-adquisicion';
import type { ConfiguracionDeListado, ParametrosDeListado } from '@/lib/listados';
import { normalizarIdentificador } from '@/lib/tarjetas';
import { db } from '@/server/db';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { exigirPermiso, tieneAlcanceNacional } from '@/server/permisos/verificar';

import { unidadesAsignables } from './unidades';

/**
 * Lecturas de proveedores, orígenes de adquisición, imputaciones presupuestarias y cuentas
 * contables (C.3, C.4, C.6). Las pantallas de administración exigen `admin.catalogos` con alcance
 * nacional; sin él, no hay valores. Las opciones del registro de tarjetas exigen el permiso de esa
 * pantalla (docs/03-roles-y-permisos.md, «Reglas de alcance»).
 */

const PERMISO = 'admin.catalogos';

/** El identificador llega desde la URL: si no es un UUID, el registro no existe. */
function esIdentificador(id: string): boolean {
  return z.uuid().safeParse(id).success;
}

function puedeAdministrar(usuario: ContextoDeUsuario): boolean {
  return tieneAlcanceNacional(usuario, PERMISO);
}

function pagina(parametros: { pagina: number; tamano: number }) {
  return { skip: (parametros.pagina - 1) * parametros.tamano, take: parametros.tamano };
}

const contiene = (texto: string) => ({ contains: texto, mode: 'insensitive' as const });

/** Quién creó el registro, para la ficha. */
const CREADO_POR = { select: { name: true } } as const;

export type FilaDeCatalogoDeAdquisicion = {
  clave: string;
  nombre: string;
  descripcion: string;
  ruta: string;
  activos: number;
  total: number;
};

/** Los cuatro catálogos de adquisición, con cuántos valores tiene cada uno. Es una lista cerrada. */
export async function listarCatalogosDeAdquisicion(
  usuario: ContextoDeUsuario,
): Promise<FilaDeCatalogoDeAdquisicion[]> {
  if (!puedeAdministrar(usuario)) return [];
  const [
    proveedores,
    proveedoresActivos,
    origenes,
    origenesActivos,
    imputaciones,
    imputacionesActivas,
    cuentas,
    cuentasActivas,
  ] = await Promise.all([
    db.proveedor.count(),
    db.proveedor.count({ where: { activo: true } }),
    db.origenAdquisicion.count(),
    db.origenAdquisicion.count({ where: { activo: true } }),
    db.imputacionPresupuestaria.count(),
    db.imputacionPresupuestaria.count({ where: { activa: true } }),
    db.cuentaContable.count(),
    db.cuentaContable.count({ where: { activa: true } }),
  ]);
  return [
    {
      clave: 'proveedores',
      nombre: 'Proveedores',
      descripcion: 'Emisores de las tarjetas, con su RUT.',
      ruta: '/administracion/catalogos/proveedores',
      activos: proveedoresActivos,
      total: proveedores,
    },
    {
      clave: 'origenes',
      nombre: 'Orígenes de adquisición',
      descripcion: 'Órdenes de compra, convenios y proyectos con que se adquieren las tarjetas.',
      ruta: '/administracion/catalogos/origenes',
      activos: origenesActivos,
      total: origenes,
    },
    {
      clave: 'imputaciones',
      nombre: 'Imputaciones presupuestarias',
      descripcion: 'Subtítulo, ítem y asignación del clasificador presupuestario.',
      ruta: '/administracion/catalogos/imputaciones',
      activos: imputacionesActivas,
      total: imputaciones,
    },
    {
      clave: 'cuentas-contables',
      nombre: 'Cuentas contables',
      descripcion: 'Cuentas contables con que se registran las tarjetas.',
      ruta: '/administracion/catalogos/cuentas-contables',
      activos: cuentasActivas,
      total: cuentas,
    },
  ];
}

// Proveedores (C.4)

export const LISTADO_DE_PROVEEDORES = {
  ordenes: ['razonSocial', 'rut'],
  ordenPorDefecto: 'razonSocial',
  filtros: { estado: ['activos', 'desactivados'] },
} as const satisfies ConfiguracionDeListado<string, string>;

export type OrdenDeProveedores = (typeof LISTADO_DE_PROVEEDORES.ordenes)[number];
export type FiltroDeProveedores = keyof typeof LISTADO_DE_PROVEEDORES.filtros;

export type FilaDeProveedor = {
  id: string;
  rut: string;
  razonSocial: string;
  nombreFantasia: string | null;
  activo: boolean;
  version: number;
};

const COLUMNAS_DEL_PROVEEDOR = {
  id: true,
  rut: true,
  razonSocial: true,
  nombreFantasia: true,
  activo: true,
  version: true,
} as const;

export async function listarProveedores(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeListado<OrdenDeProveedores, FiltroDeProveedores>,
): Promise<{ filas: FilaDeProveedor[]; total: number }> {
  if (!puedeAdministrar(usuario)) return { filas: [], total: 0 };
  const { busqueda, filtros } = parametros;
  const where: Prisma.ProveedorWhereInput = {
    AND: [
      busqueda
        ? {
            OR: [
              { razonSocial: contiene(busqueda) },
              { nombreFantasia: contiene(busqueda) },
              // El RUT se guarda sin puntos.
              { rut: contiene(busqueda.replace(/\./g, '')) },
            ],
          }
        : {},
      filtros.estado ? { activo: filtros.estado === 'activos' } : {},
    ],
  };
  const [total, filas] = await Promise.all([
    db.proveedor.count({ where }),
    db.proveedor.findMany({
      where,
      orderBy: [{ [parametros.orden]: parametros.direccion }, { rut: 'asc' }],
      ...pagina(parametros),
      select: COLUMNAS_DEL_PROVEEDOR,
    }),
  ]);
  return { filas, total };
}

export type DetalleDeProveedor = FilaDeProveedor & {
  creadoEn: Date;
  creadoPor: string | null;
  tarjetas: number;
};

/** Un proveedor, o null si no existe o el usuario no administra los catálogos. */
export async function obtenerProveedor(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<DetalleDeProveedor | null> {
  if (!puedeAdministrar(usuario) || !esIdentificador(id)) return null;
  const proveedor = await db.proveedor.findUnique({
    where: { id },
    select: {
      ...COLUMNAS_DEL_PROVEEDOR,
      creadoEn: true,
      creadoPor: CREADO_POR,
      _count: { select: { tarjetas: true } },
    },
  });
  if (!proveedor) return null;
  const { creadoPor, _count, ...datos } = proveedor;
  return { ...datos, creadoPor: creadoPor?.name ?? null, tarjetas: _count.tarjetas };
}

// Orígenes de adquisición (C.3)

export const LISTADO_DE_ORIGENES = {
  ordenes: ['tipo', 'numero', 'fecha'],
  ordenPorDefecto: 'tipo',
  filtros: { tipo: TIPOS_DE_ORIGEN, estado: ['activos', 'desactivados'] },
} as const satisfies ConfiguracionDeListado<string, string>;

export type OrdenDeOrigenes = (typeof LISTADO_DE_ORIGENES.ordenes)[number];
export type FiltroDeOrigenes = keyof typeof LISTADO_DE_ORIGENES.filtros;

export type FilaDeOrigen = {
  id: string;
  tipo: TipoDeOrigen;
  numero: string;
  descripcion: string | null;
  fecha: Date | null;
  montoTotal: number | null;
  activo: boolean;
  version: number;
  proveedor: { id: string; rut: string; razonSocial: string; activo: boolean } | null;
};

const COLUMNAS_DEL_ORIGEN = {
  id: true,
  tipo: true,
  numero: true,
  descripcion: true,
  fecha: true,
  montoTotal: true,
  activo: true,
  version: true,
  proveedor: { select: { id: true, rut: true, razonSocial: true, activo: true } },
} as const;

function ordenDeOrigenes(
  orden: OrdenDeOrigenes,
  direccion: Prisma.SortOrder,
): Prisma.OrigenAdquisicionOrderByWithRelationInput[] {
  if (orden === 'fecha') return [{ fecha: { sort: direccion, nulls: 'last' } }, { numero: 'asc' }];
  if (orden === 'numero') return [{ numero: direccion }, { tipo: 'asc' }];
  return [{ tipo: direccion }, { numero: 'asc' }];
}

export async function listarOrigenes(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeListado<OrdenDeOrigenes, FiltroDeOrigenes>,
): Promise<{ filas: FilaDeOrigen[]; total: number }> {
  if (!puedeAdministrar(usuario)) return { filas: [], total: 0 };
  const { busqueda, filtros } = parametros;
  const tipo = TIPOS_DE_ORIGEN.find((valor) => valor === filtros.tipo);
  const where: Prisma.OrigenAdquisicionWhereInput = {
    AND: [
      busqueda
        ? {
            OR: [
              // El número se guarda sin espacios y en mayúsculas.
              { numero: { contains: normalizarIdentificador(busqueda) } },
              { descripcion: contiene(busqueda) },
              { proveedor: { razonSocial: contiene(busqueda) } },
            ],
          }
        : {},
      tipo ? { tipo } : {},
      filtros.estado ? { activo: filtros.estado === 'activos' } : {},
    ],
  };
  const [total, filas] = await Promise.all([
    db.origenAdquisicion.count({ where }),
    db.origenAdquisicion.findMany({
      where,
      orderBy: ordenDeOrigenes(parametros.orden, parametros.direccion),
      ...pagina(parametros),
      select: COLUMNAS_DEL_ORIGEN,
    }),
  ]);
  return { filas, total };
}

export type DetalleDeOrigen = FilaDeOrigen & {
  creadoEn: Date;
  creadoPor: string | null;
  tarjetas: number;
};

/** Un origen de adquisición, o null si no existe o el usuario no administra los catálogos. */
export async function obtenerOrigen(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<DetalleDeOrigen | null> {
  if (!puedeAdministrar(usuario) || !esIdentificador(id)) return null;
  const origen = await db.origenAdquisicion.findUnique({
    where: { id },
    select: {
      ...COLUMNAS_DEL_ORIGEN,
      creadoEn: true,
      creadoPor: CREADO_POR,
      _count: { select: { tarjetas: true } },
    },
  });
  if (!origen) return null;
  const { creadoPor, _count, ...datos } = origen;
  return { ...datos, creadoPor: creadoPor?.name ?? null, tarjetas: _count.tarjetas };
}

// Imputaciones presupuestarias (C.6)

export const LISTADO_DE_IMPUTACIONES = {
  ordenes: ['codigo', 'denominacion'],
  ordenPorDefecto: 'codigo',
  filtros: { estado: ['activas', 'desactivadas'] },
} as const satisfies ConfiguracionDeListado<string, string>;

export type OrdenDeImputaciones = (typeof LISTADO_DE_IMPUTACIONES.ordenes)[number];
export type FiltroDeImputaciones = keyof typeof LISTADO_DE_IMPUTACIONES.filtros;

export type FilaDeImputacion = {
  id: string;
  codigo: string;
  subtitulo: string;
  item: string;
  asignacion: string;
  denominacion: string;
  activa: boolean;
  version: number;
};

const COLUMNAS_DE_LA_IMPUTACION = {
  id: true,
  codigo: true,
  subtitulo: true,
  item: true,
  asignacion: true,
  denominacion: true,
  activa: true,
  version: true,
} as const;

export async function listarImputaciones(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeListado<OrdenDeImputaciones, FiltroDeImputaciones>,
): Promise<{ filas: FilaDeImputacion[]; total: number }> {
  if (!puedeAdministrar(usuario)) return { filas: [], total: 0 };
  const { busqueda, filtros } = parametros;
  const where: Prisma.ImputacionPresupuestariaWhereInput = {
    AND: [
      busqueda
        ? { OR: [{ codigo: contiene(busqueda) }, { denominacion: contiene(busqueda) }] }
        : {},
      filtros.estado ? { activa: filtros.estado === 'activas' } : {},
    ],
  };
  const [total, filas] = await Promise.all([
    db.imputacionPresupuestaria.count({ where }),
    db.imputacionPresupuestaria.findMany({
      where,
      orderBy: [{ [parametros.orden]: parametros.direccion }, { codigo: 'asc' }],
      ...pagina(parametros),
      select: COLUMNAS_DE_LA_IMPUTACION,
    }),
  ]);
  return { filas, total };
}

export type DetalleDeImputacion = FilaDeImputacion & {
  creadoEn: Date;
  creadoPor: string | null;
  tarjetas: number;
};

/** Una imputación presupuestaria, o null si no existe o el usuario no administra los catálogos. */
export async function obtenerImputacion(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<DetalleDeImputacion | null> {
  if (!puedeAdministrar(usuario) || !esIdentificador(id)) return null;
  const imputacion = await db.imputacionPresupuestaria.findUnique({
    where: { id },
    select: {
      ...COLUMNAS_DE_LA_IMPUTACION,
      creadoEn: true,
      creadoPor: CREADO_POR,
      _count: { select: { tarjetas: true } },
    },
  });
  if (!imputacion) return null;
  const { creadoPor, _count, ...datos } = imputacion;
  return { ...datos, creadoPor: creadoPor?.name ?? null, tarjetas: _count.tarjetas };
}

// Cuentas contables (C.6)

export const LISTADO_DE_CUENTAS = {
  ordenes: ['codigo', 'nombre'],
  ordenPorDefecto: 'codigo',
  filtros: { estado: ['activas', 'desactivadas'] },
} as const satisfies ConfiguracionDeListado<string, string>;

export type OrdenDeCuentas = (typeof LISTADO_DE_CUENTAS.ordenes)[number];
export type FiltroDeCuentas = keyof typeof LISTADO_DE_CUENTAS.filtros;

export type FilaDeCuenta = {
  id: string;
  codigo: string;
  nombre: string;
  activa: boolean;
  version: number;
};

const COLUMNAS_DE_LA_CUENTA = {
  id: true,
  codigo: true,
  nombre: true,
  activa: true,
  version: true,
} as const;

export async function listarCuentas(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeListado<OrdenDeCuentas, FiltroDeCuentas>,
): Promise<{ filas: FilaDeCuenta[]; total: number }> {
  if (!puedeAdministrar(usuario)) return { filas: [], total: 0 };
  const { busqueda, filtros } = parametros;
  const where: Prisma.CuentaContableWhereInput = {
    AND: [
      busqueda ? { OR: [{ codigo: contiene(busqueda) }, { nombre: contiene(busqueda) }] } : {},
      filtros.estado ? { activa: filtros.estado === 'activas' } : {},
    ],
  };
  const [total, filas] = await Promise.all([
    db.cuentaContable.count({ where }),
    db.cuentaContable.findMany({
      where,
      orderBy: [{ [parametros.orden]: parametros.direccion }, { codigo: 'asc' }],
      ...pagina(parametros),
      select: COLUMNAS_DE_LA_CUENTA,
    }),
  ]);
  return { filas, total };
}

export type DetalleDeCuenta = FilaDeCuenta & {
  creadoEn: Date;
  creadoPor: string | null;
  tarjetas: number;
};

/** Una cuenta contable, o null si no existe o el usuario no administra los catálogos. */
export async function obtenerCuenta(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<DetalleDeCuenta | null> {
  if (!puedeAdministrar(usuario) || !esIdentificador(id)) return null;
  const cuenta = await db.cuentaContable.findUnique({
    where: { id },
    select: {
      ...COLUMNAS_DE_LA_CUENTA,
      creadoEn: true,
      creadoPor: CREADO_POR,
      _count: { select: { tarjetas: true } },
    },
  });
  if (!cuenta) return null;
  const { creadoPor, _count, ...datos } = cuenta;
  return { ...datos, creadoPor: creadoPor?.name ?? null, tarjetas: _count.tarjetas };
}

// Opciones para elegir

export type OpcionDeCatalogoDeAdquisicion = { valor: string; etiqueta: string };

function porEtiqueta(a: OpcionDeCatalogoDeAdquisicion, b: OpcionDeCatalogoDeAdquisicion) {
  return a.etiqueta.localeCompare(b.etiqueta, 'es');
}

/**
 * Proveedores activos para elegir, con el permiso de la pantalla que los ofrece. Al editar un
 * origen, su proveedor se ofrece aunque esté desactivado (`conservar`), marcado así.
 */
export async function opcionesDeProveedores(
  usuario: ContextoDeUsuario,
  permiso: ClaveDePermiso,
  conservar?: string | null,
): Promise<OpcionDeCatalogoDeAdquisicion[]> {
  exigirPermiso(usuario, permiso);
  const proveedores = await db.proveedor.findMany({
    where: {
      OR: [
        { activo: true },
        ...(conservar && esIdentificador(conservar) ? [{ id: conservar }] : []),
      ],
    },
    select: { id: true, rut: true, razonSocial: true, nombreFantasia: true, activo: true },
  });
  return proveedores
    .map((proveedor) => ({
      valor: proveedor.id,
      etiqueta: proveedor.activo
        ? etiquetaDeProveedor(proveedor)
        : `${etiquetaDeProveedor(proveedor)} (desactivado)`,
    }))
    .sort(porEtiqueta);
}

export type OpcionDeUnidad = OpcionDeCatalogoDeAdquisicion & { esLaPrincipal: boolean };

export type OpcionesDelRegistro = {
  proveedores: OpcionDeCatalogoDeAdquisicion[];
  origenes: OpcionDeCatalogoDeAdquisicion[];
  imputaciones: OpcionDeCatalogoDeAdquisicion[];
  cuentas: OpcionDeCatalogoDeAdquisicion[];
  /** Unidades activas donde el usuario registra tarjetas (RN-18). */
  unidades: OpcionDeUnidad[];
};

/**
 * Lo que ofrece el formulario de registro de tarjetas (C.1): los valores activos de los cuatro
 * catálogos y las unidades activas del alcance de `tarjetas.crear`.
 */
export async function opcionesParaRegistrarTarjeta(
  usuario: ContextoDeUsuario,
): Promise<OpcionesDelRegistro> {
  const permiso = 'tarjetas.crear';
  exigirPermiso(usuario, permiso);
  const [proveedores, origenes, imputaciones, cuentas, unidades, principal] = await Promise.all([
    opcionesDeProveedores(usuario, permiso),
    db.origenAdquisicion.findMany({
      where: { activo: true },
      orderBy: [{ tipo: 'asc' }, { numero: 'asc' }],
      select: { id: true, tipo: true, numero: true },
    }),
    db.imputacionPresupuestaria.findMany({
      where: { activa: true },
      orderBy: { codigo: 'asc' },
      select: {
        id: true,
        codigo: true,
        subtitulo: true,
        item: true,
        asignacion: true,
        denominacion: true,
      },
    }),
    db.cuentaContable.findMany({
      where: { activa: true },
      orderBy: { codigo: 'asc' },
      select: { id: true, codigo: true, nombre: true },
    }),
    unidadesAsignables(usuario, permiso),
    db.user.findUnique({ where: { id: usuario.id }, select: { unidadPrincipalId: true } }),
  ]);
  return {
    proveedores,
    origenes: origenes.map((origen) => ({ valor: origen.id, etiqueta: etiquetaDeOrigen(origen) })),
    imputaciones: imputaciones.map((imputacion) => ({
      valor: imputacion.id,
      etiqueta: etiquetaDeImputacion(imputacion),
    })),
    cuentas: cuentas.map((cuenta) => ({ valor: cuenta.id, etiqueta: etiquetaDeCuenta(cuenta) })),
    unidades: unidades.map((unidad) => ({
      valor: unidad.id,
      etiqueta: `${unidad.codigo} · ${unidad.nombre}`,
      esLaPrincipal: unidad.id === principal?.unidadPrincipalId,
    })),
  };
}

import { z } from 'zod';

import type { Prisma } from '@/generated/prisma/client';
import {
  describirCondiciones,
  esFlujoGeneral,
  flujosQueNoSeAplican,
  type AlcanceDeNivel,
  type CondicionesDeFlujo,
} from '@/lib/flujos';
import type { ConfiguracionDeListado, ParametrosDeListado } from '@/lib/listados';
import { db } from '@/server/db';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { tieneAlcanceNacional } from '@/server/permisos/verificar';

/**
 * Lecturas de los flujos de aprobación para las pantallas (G.1, L.3, J.12). Los flujos valen para
 * toda la institución: los ve quien tiene `admin.flujos` con alcance nacional, como los roles
 * (docs/03-roles-y-permisos.md, «Reglas de alcance»).
 */

const PERMISO = 'admin.flujos';

/** El identificador llega desde la URL: si no es un UUID, el registro no existe. */
function esIdentificador(id: string): boolean {
  return z.uuid().safeParse(id).success;
}

function puedeVerFlujos(usuario: ContextoDeUsuario): boolean {
  return tieneAlcanceNacional(usuario, PERMISO);
}

export const LISTADO_DE_FLUJOS = {
  ordenes: ['prioridad', 'nombre'],
  ordenPorDefecto: 'prioridad',
  direccionPorDefecto: 'desc',
  filtros: { estado: ['activos', 'desactivados'] },
} as const satisfies ConfiguracionDeListado<string, string>;

export type OrdenDeFlujos = (typeof LISTADO_DE_FLUJOS.ordenes)[number];
export type FiltroDeFlujos = keyof typeof LISTADO_DE_FLUJOS.filtros;

const CONDICIONES = {
  tipoUnidad: true,
  regionCodigo: true,
  montoDesde: true,
  montoHasta: true,
} as const satisfies Prisma.FlujoAprobacionSelect;

const NIVELES = {
  orderBy: { orden: 'asc' },
  select: {
    orden: true,
    nombre: true,
    rolId: true,
    alcance: true,
    plazoDiasHabiles: true,
    requiereFirma: true,
    rol: { select: { nombre: true, activo: true } },
  },
} as const;

export type NivelDelFlujo = {
  orden: number;
  nombre: string;
  rolId: string;
  rol: string;
  rolActivo: boolean;
  alcance: AlcanceDeNivel;
  plazoDiasHabiles: number;
  requiereFirma: boolean;
};

type NivelLeido = {
  orden: number;
  nombre: string;
  rolId: string;
  alcance: AlcanceDeNivel;
  plazoDiasHabiles: number;
  requiereFirma: boolean;
  rol: { nombre: string; activo: boolean };
};

function aNivel({ rol, ...nivel }: NivelLeido): NivelDelFlujo {
  return { ...nivel, rol: rol.nombre, rolActivo: rol.activo };
}

/**
 * Avisos de un flujo que no impiden guardarlo, pero sí que funcione: que un flujo general de mayor
 * prioridad lo alcance antes con toda rendición, o que el rol de un nivel esté desactivado.
 */
function avisosDelFlujo(
  flujo: { id: string; activo: boolean; niveles: readonly NivelDelFlujo[] },
  sinEfecto: ReadonlyMap<string, string>,
): string[] {
  const avisos: string[] = [];
  const general = sinEfecto.get(flujo.id);
  if (flujo.activo && general) {
    avisos.push(
      `Nunca se aplica: el flujo general «${general}» tiene mayor prioridad y vale para toda rendición.`,
    );
  }
  for (const nivel of flujo.niveles) {
    if (!nivel.rolActivo) {
      avisos.push(
        `El rol «${nivel.rol}» del nivel ${nivel.orden} está desactivado: nadie puede resolver ese nivel.`,
      );
    }
  }
  return avisos;
}

/** Los flujos activos que nunca se aplican, mirando todos los activos, no solo la página. */
async function flujosSinEfecto(): Promise<Map<string, string>> {
  const activos = await db.flujoAprobacion.findMany({
    where: { activo: true },
    select: { id: true, nombre: true, activo: true, prioridad: true, ...CONDICIONES },
  });
  return flujosQueNoSeAplican(activos);
}

export type FilaDeFlujo = {
  id: string;
  nombre: string;
  prioridad: number;
  activo: boolean;
  condiciones: string[];
  niveles: NivelDelFlujo[];
  avisos: string[];
};

export async function listarFlujos(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeListado<OrdenDeFlujos, FiltroDeFlujos>,
): Promise<{ filas: FilaDeFlujo[]; total: number }> {
  if (!puedeVerFlujos(usuario)) return { filas: [], total: 0 };
  const { busqueda, filtros } = parametros;
  const where: Prisma.FlujoAprobacionWhereInput = {
    AND: [
      busqueda ? { nombre: { contains: busqueda, mode: 'insensitive' } } : {},
      filtros.estado ? { activo: filtros.estado === 'activos' } : {},
    ],
  };
  const orderBy: Prisma.FlujoAprobacionOrderByWithRelationInput[] =
    parametros.orden === 'nombre'
      ? [{ nombre: parametros.direccion }]
      : [{ prioridad: parametros.direccion }, { nombre: 'asc' }];
  const [total, flujos, sinEfecto] = await Promise.all([
    db.flujoAprobacion.count({ where }),
    db.flujoAprobacion.findMany({
      where,
      orderBy,
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: {
        id: true,
        nombre: true,
        prioridad: true,
        activo: true,
        ...CONDICIONES,
        niveles: NIVELES,
      },
    }),
    flujosSinEfecto(),
  ]);
  return {
    total,
    filas: flujos.map(({ tipoUnidad, regionCodigo, montoDesde, montoHasta, ...flujo }) => {
      const niveles = flujo.niveles.map(aNivel);
      return {
        id: flujo.id,
        nombre: flujo.nombre,
        prioridad: flujo.prioridad,
        activo: flujo.activo,
        condiciones: describirCondiciones({ tipoUnidad, regionCodigo, montoDesde, montoHasta }),
        niveles,
        avisos: avisosDelFlujo({ ...flujo, niveles }, sinEfecto),
      };
    }),
  };
}

export type DetalleDeFlujo = {
  id: string;
  nombre: string;
  prioridad: number;
  activo: boolean;
  version: number;
  condiciones: CondicionesDeFlujo;
  /** Las condiciones en palabras. */
  descripcionDeCondiciones: string[];
  esGeneral: boolean;
  niveles: NivelDelFlujo[];
  avisos: string[];
  creadoEn: Date;
  /** Quién lo creó; null si lo creó la semilla. */
  creadoPor: string | null;
};

/** Un flujo, o null si no existe o el usuario no tiene `admin.flujos` con alcance nacional. */
export async function obtenerFlujo(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<DetalleDeFlujo | null> {
  if (!puedeVerFlujos(usuario) || !esIdentificador(id)) return null;
  const flujo = await db.flujoAprobacion.findUnique({
    where: { id },
    select: {
      id: true,
      nombre: true,
      prioridad: true,
      activo: true,
      version: true,
      ...CONDICIONES,
      creadoEn: true,
      creadoPor: { select: { name: true } },
      niveles: NIVELES,
    },
  });
  if (!flujo) return null;
  const condiciones: CondicionesDeFlujo = {
    tipoUnidad: flujo.tipoUnidad,
    regionCodigo: flujo.regionCodigo,
    montoDesde: flujo.montoDesde,
    montoHasta: flujo.montoHasta,
  };
  const niveles = flujo.niveles.map(aNivel);
  return {
    id: flujo.id,
    nombre: flujo.nombre,
    prioridad: flujo.prioridad,
    activo: flujo.activo,
    version: flujo.version,
    condiciones,
    descripcionDeCondiciones: describirCondiciones(condiciones),
    esGeneral: esFlujoGeneral(condiciones),
    niveles,
    avisos: avisosDelFlujo({ ...flujo, niveles }, await flujosSinEfecto()),
    creadoEn: flujo.creadoEn,
    creadoPor: flujo.creadoPor?.name ?? null,
  };
}

/**
 * Roles que se ofrecen para resolver un nivel: los activos, y los que el flujo ya usa aunque se hayan
 * desactivado, para que el formulario los muestre y el flujo los conserve.
 */
export async function rolesParaLosNiveles(
  usuario: ContextoDeUsuario,
  conservar: readonly string[] = [],
): Promise<{ valor: string; etiqueta: string }[]> {
  if (!puedeVerFlujos(usuario)) return [];
  const roles = await db.rol.findMany({
    where: { OR: [{ activo: true }, { id: { in: [...conservar] } }] },
    orderBy: { nombre: 'asc' },
    select: { id: true, nombre: true, activo: true },
  });
  return roles.map((rol) => ({
    valor: rol.id,
    etiqueta: rol.activo ? rol.nombre : `${rol.nombre} (desactivado)`,
  }));
}

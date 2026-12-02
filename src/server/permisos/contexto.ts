import type { Prisma } from '@/generated/prisma/client';

import { esClaveDePermiso, type ClaveDePermiso } from './catalogo';

/**
 * Usuario de la sesión, con lo que puede hacer y dónde (docs/03-roles-y-permisos.md, «Modelo»). Lo
 * entrega src/server/sesion.ts una vez por petición, armado con sus roles vigentes.
 */
export type ContextoDeUsuario = {
  id: string;
  nombre: string;
  /** Nombres de sus roles vigentes, separados por comas, para la bitácora. Null si no tiene. */
  rol: string | null;
  permisos: ReadonlySet<string>;
  /**
   * Alcance de cada permiso: las rutas de las unidades donde el usuario lo ejerce. Cada ruta
   * incluye a todas las unidades que dependen de ella (`/nac/` es todo el país).
   */
  alcances: ReadonlyMap<ClaveDePermiso, readonly string[]>;
};

/** Un rol vigente del usuario, con la ruta de su unidad de alcance y las claves que da. */
export type AsignacionVigente = {
  rol: string;
  ruta: string;
  permisos: readonly string[];
};

/** Las rutas que no dependen de otra de la lista: `/nac/` ya cubre a `/nac/r08/`. */
export function raicesDe(rutas: readonly string[]): string[] {
  const unicas = [...new Set(rutas)].sort();
  return unicas.filter((ruta) => !unicas.some((otra) => otra !== ruta && ruta.startsWith(otra)));
}

/**
 * Contexto con los roles vigentes del usuario: sus permisos se suman, y el alcance de cada permiso
 * son las unidades de las asignaciones cuyo rol lo da. Una clave que ya no está en el catálogo no
 * cuenta.
 */
export function armarContexto(
  usuario: { id: string; nombre: string },
  asignaciones: readonly AsignacionVigente[],
): ContextoDeUsuario {
  const rutasPorPermiso = new Map<ClaveDePermiso, string[]>();
  for (const { ruta, permisos } of asignaciones) {
    for (const clave of permisos) {
      if (!esClaveDePermiso(clave)) continue;
      rutasPorPermiso.set(clave, [...(rutasPorPermiso.get(clave) ?? []), ruta]);
    }
  }
  const alcances = new Map(
    [...rutasPorPermiso].map(([clave, rutas]) => [clave, raicesDe(rutas)] as const),
  );
  const roles = [...new Set(asignaciones.map((asignacion) => asignacion.rol))].sort((a, b) =>
    a.localeCompare(b, 'es'),
  );
  return {
    id: usuario.id,
    nombre: usuario.nombre,
    rol: roles.length > 0 ? roles.join(', ') : null,
    permisos: new Set(alcances.keys()),
    alcances,
  };
}

/** Asignaciones vigentes en `ahora`: ya empezaron y no han terminado. */
export function vigentesEn(ahora: Date): Prisma.UsuarioRolWhereInput {
  return {
    vigenteDesde: { lte: ahora },
    OR: [{ vigenteHasta: null }, { vigenteHasta: { gt: ahora } }],
  };
}

/**
 * Lee los roles vigentes del usuario y arma su contexto. Solo cuentan los roles activos. La ruta de
 * cada unidad se lee aquí, porque cambia si cambia un código.
 */
export async function cargarContexto(
  cliente: Pick<Prisma.TransactionClient, 'usuarioRol'>,
  usuario: { id: string; nombre: string },
  ahora: Date,
): Promise<ContextoDeUsuario> {
  const asignaciones = await cliente.usuarioRol.findMany({
    where: { AND: [{ usuarioId: usuario.id, rol: { activo: true } }, vigentesEn(ahora)] },
    select: {
      unidad: { select: { ruta: true } },
      rol: {
        select: { nombre: true, permisos: { select: { permiso: { select: { clave: true } } } } },
      },
    },
  });
  return armarContexto(
    usuario,
    asignaciones.map(({ unidad, rol }) => ({
      rol: rol.nombre,
      ruta: unidad.ruta,
      permisos: rol.permisos.map(({ permiso }) => permiso.clave),
    })),
  );
}

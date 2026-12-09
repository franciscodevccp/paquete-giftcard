import type { TipoAlerta } from '@/generated/prisma/client';
import type { ClienteDeTransaccion } from '@/server/acciones/cliente';
import { vigentesEn } from '@/server/permisos/contexto';

/**
 * Reglas de alerta y destinatarios de cada alerta (RN-94, RN-95; docs/05-reglas-de-negocio.md,
 * sección 6).
 */

/** Regla de un tipo de alerta, como la usa el motor. */
export type ReglaDeAlerta = {
  tipo: TipoAlerta;
  activa: boolean;
  canalPlataforma: boolean;
  canalCorreo: boolean;
  alResponsable: boolean;
  /** Roles destinatarios. */
  rolIds: string[];
};

/** Las reglas de alerta guardadas, por tipo. Un tipo sin regla no se evalúa. */
export async function leerReglas(
  tx: ClienteDeTransaccion,
): Promise<Map<TipoAlerta, ReglaDeAlerta>> {
  const reglas = await tx.reglaAlerta.findMany({
    select: {
      tipo: true,
      activa: true,
      canalPlataforma: true,
      canalCorreo: true,
      alResponsable: true,
      roles: { select: { rolId: true } },
    },
  });
  return new Map(
    reglas.map(({ roles, ...regla }) => [
      regla.tipo,
      { ...regla, rolIds: roles.map(({ rolId }) => rolId) },
    ]),
  );
}

/** Lo que el cálculo de destinatarios necesita de una alerta. */
export type AlertaConDestinatarios = {
  tipo: TipoAlerta;
  unidadId: string;
  responsableId: string | null;
};

/**
 * Prepara el cálculo de los destinatarios de un grupo de alertas, con tres lecturas para todo el
 * grupo. Una alerta avisa a:
 *
 * - La persona a cargo del registro, si la regla avisa al responsable.
 * - Cada persona que tiene vigente uno de los roles destinatarios de la regla, con alcance sobre la
 *   unidad de la alerta: la unidad de la asignación del rol es la de la alerta o una superior. El rol
 *   debe estar activo y dar `alertas.ver`, para no avisar a quien no puede ver alertas.
 *
 * En los dos casos, solo a personas con la cuenta activa.
 */
export async function prepararDestinatarios(
  tx: ClienteDeTransaccion,
  reglas: Map<TipoAlerta, ReglaDeAlerta>,
  alertas: readonly AlertaConDestinatarios[],
  ahora: Date,
): Promise<(alerta: AlertaConDestinatarios) => string[]> {
  if (alertas.length === 0) return () => [];

  const rolIds = [...new Set([...reglas.values()].flatMap(({ rolIds }) => rolIds))];
  const asignaciones =
    rolIds.length === 0
      ? []
      : await tx.usuarioRol.findMany({
          where: {
            AND: [
              vigentesEn(ahora),
              {
                rolId: { in: rolIds },
                rol: { activo: true, permisos: { some: { permiso: { clave: 'alertas.ver' } } } },
                usuario: { estado: 'ACTIVO' },
              },
            ],
          },
          select: { usuarioId: true, rolId: true, unidad: { select: { ruta: true } } },
          orderBy: { id: 'asc' },
        });

  const unidadIds = [...new Set(alertas.map(({ unidadId }) => unidadId))];
  const rutas = new Map(
    (
      await tx.unidadOrganizacional.findMany({
        where: { id: { in: unidadIds } },
        select: { id: true, ruta: true },
      })
    ).map(({ id, ruta }) => [id, ruta]),
  );

  const responsableIds = [
    ...new Set(
      alertas.flatMap(({ tipo, responsableId }) =>
        responsableId && reglas.get(tipo)?.alResponsable ? [responsableId] : [],
      ),
    ),
  ];
  const responsablesActivos = new Set(
    responsableIds.length === 0
      ? []
      : (
          await tx.user.findMany({
            where: { id: { in: responsableIds }, estado: 'ACTIVO' },
            select: { id: true },
          })
        ).map(({ id }) => id),
  );

  return (alerta) => {
    const regla = reglas.get(alerta.tipo);
    const ruta = rutas.get(alerta.unidadId);
    if (!regla || !ruta) return [];
    const destinatarios = new Set<string>();
    if (
      regla.alResponsable &&
      alerta.responsableId &&
      responsablesActivos.has(alerta.responsableId)
    ) {
      destinatarios.add(alerta.responsableId);
    }
    for (const asignacion of asignaciones) {
      if (regla.rolIds.includes(asignacion.rolId) && ruta.startsWith(asignacion.unidad.ruta)) {
        destinatarios.add(asignacion.usuarioId);
      }
    }
    return [...destinatarios].sort();
  };
}

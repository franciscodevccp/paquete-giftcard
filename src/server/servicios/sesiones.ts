import type { Prisma } from '@/generated/prisma/client';
import { registrarAcceso } from '@/server/auditoria/registro-de-accesos';
import { leerParametrosDeSeguridad } from '@/server/parametros';

/**
 * Reglas de vida de las sesiones (B.3; docs/08-seguridad.md, sección 2). Una sesión vence por
 * inactividad (`seguridad.sesion_inactividad_minutos`, 30 por defecto) o al cumplir su vida máxima
 * de 12 horas (`expiresAt`, que fija Better Auth al crearla y no se renueva).
 *
 * La última actividad es `updatedAt`: la validación de cada petición la adelanta como mucho una vez
 * por minuto (src/server/servicios/acceso.ts).
 *
 * Este módulo no usa Better Auth: lo usa también el proceso de trabajos.
 */

/** Condición de una sesión vencida a la hora `ahora`. */
export function condicionDeSesionVencida(
  ahora: Date,
  inactividadMinutos: number,
): Prisma.SessionWhereInput {
  const ultimaActividadValida = new Date(ahora.getTime() - inactividadMinutos * 60_000);
  return { OR: [{ expiresAt: { lte: ahora } }, { updatedAt: { lte: ultimaActividadValida } }] };
}

/**
 * Cierra y registra las sesiones vencidas que nadie volvió a usar. Lo corre cada 15 minutos la tarea
 * `sesiones.cerrar_vencidas`. Correrlo dos veces no registra nada dos veces: cada sesión se borra
 * y se registra en el mismo paso, y la segunda vez ya no existe.
 */
export async function cerrarSesionesVencidas(
  tx: Prisma.TransactionClient,
  ahora: Date,
): Promise<number> {
  const { sesionInactividadMinutos } = await leerParametrosDeSeguridad(tx);
  const vencida = condicionDeSesionVencida(ahora, sesionInactividadMinutos);
  const sesiones = await tx.session.findMany({
    where: vencida,
    select: { id: true, userId: true, expiresAt: true, ipAddress: true, userAgent: true },
    orderBy: { updatedAt: 'asc' },
    take: 1000,
  });

  let cerradas = 0;
  for (const sesion of sesiones) {
    // Se borra solo si sigue vencida: pudo volver a usarse entre la lectura y el borrado.
    const { count } = await tx.session.deleteMany({ where: { id: sesion.id, ...vencida } });
    if (count === 0) continue;
    await registrarAcceso(tx, {
      evento: 'SESION_EXPIRADA',
      usuarioId: sesion.userId,
      ip: sesion.ipAddress,
      agenteUsuario: sesion.userAgent,
      detalle: { motivo: sesion.expiresAt <= ahora ? 'VIDA_MAXIMA' : 'INACTIVIDAD' },
      fecha: ahora,
    });
    cerradas += 1;
  }
  return cerradas;
}

/** Por qué se cierran las sesiones de un usuario: queda en el registro de accesos. */
export type MotivoDeRevocacion = 'BLOQUEO_MANUAL' | 'DESACTIVACION' | 'ADMINISTRADOR' | 'MI_CUENTA';

/**
 * Cierra en el acto las sesiones de un usuario, o solo una de ellas, y lo registra con un evento
 * `SESIONES_REVOCADAS` (B.3, B.8). Devuelve cuántas cerró; si no había ninguna, no registra nada.
 */
export async function revocarSesiones(
  tx: Prisma.TransactionClient,
  { usuarioId, sesionId }: { usuarioId: string; sesionId?: string },
  motivo: MotivoDeRevocacion,
  ahora: Date,
): Promise<number> {
  const { count } = await tx.session.deleteMany({
    where: { userId: usuarioId, ...(sesionId ? { id: sesionId } : {}) },
  });
  if (count > 0) {
    await registrarAcceso(tx, {
      evento: 'SESIONES_REVOCADAS',
      usuarioId,
      detalle: { motivo, sesiones: count },
      fecha: ahora,
    });
  }
  return count;
}

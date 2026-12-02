import type { SesionValida } from '@/server/acceso';
import { db } from '@/server/db';

/**
 * Lecturas del registro de accesos para las pantallas. Cada una se limita a los datos del propio
 * usuario de la sesión. La consulta del registro completo es de la auditoría (T1.6).
 */

/** Ingreso correcto anterior al de la sesión actual, o null si es el primero. */
export async function ingresoAnterior(sesion: SesionValida): Promise<{ fecha: Date } | null> {
  const ingresos = await db.registroAcceso.findMany({
    where: { usuarioId: sesion.usuario.id, evento: 'INGRESO_OK' },
    orderBy: { fecha: 'desc' },
    take: 2,
    select: { fecha: true },
  });
  return ingresos[1] ?? null;
}

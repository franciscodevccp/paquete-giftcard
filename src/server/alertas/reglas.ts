import type { ClienteDeTransaccion } from '@/server/acciones/cliente';

import { DEFINICIONES_DE_ALERTA } from './definiciones';

/**
 * Crea la regla de cada tipo de alerta definido que todavía no la tiene (RN-95), con sus valores
 * iniciales: activa, con los dos canales, y el responsable y los roles destinatarios de su
 * definición. La llama `sincronizarConfiguracion`, al iniciar el servidor y en la semilla, después de
 * crear los roles de sistema. Una regla que ya existe no se toca: la edita el administrador en
 * `/administracion/alertas` (T7.2). Los roles se buscan por su nombre; si uno no existe, la regla se
 * crea sin él.
 *
 * Correrla dos veces, o en dos procesos a la vez, no repite nada: la regla se inserta omitiendo la
 * que ya existe, y sus roles se agregan solo si esta copia la creó.
 */
export async function sincronizarReglasDeAlerta(
  tx: ClienteDeTransaccion,
): Promise<{ creados: number; actualizados: number }> {
  const existentes = new Set(
    (await tx.reglaAlerta.findMany({ select: { tipo: true } })).map(({ tipo }) => tipo),
  );
  let creados = 0;
  for (const { tipo, reglaInicial } of DEFINICIONES_DE_ALERTA) {
    if (existentes.has(tipo)) continue;
    const { count } = await tx.reglaAlerta.createMany({
      data: [{ tipo, alResponsable: reglaInicial.alResponsable }],
      skipDuplicates: true,
    });
    if (count === 0) continue;
    const regla = await tx.reglaAlerta.findUniqueOrThrow({ where: { tipo }, select: { id: true } });
    const roles = await tx.rol.findMany({
      where: { nombre: { in: [...reglaInicial.roles] } },
      select: { id: true },
      orderBy: { nombre: 'asc' },
    });
    if (roles.length > 0) {
      await tx.reglaAlertaRol.createMany({
        data: roles.map(({ id }) => ({ reglaId: regla.id, rolId: id })),
        skipDuplicates: true,
      });
    }
    creados += 1;
  }
  return { creados, actualizados: 0 };
}

'use server';

import type { EstadoCorreo } from '@/generated/prisma/client';
import type { ResultadoDeAccion } from '@/server/errores';

import { definirAccion } from './cliente';
import { accionesDeCorreos as definiciones } from './definiciones/correos';

/** Acciones de los correos (T7.3). */

const alertaDePrueba = definirAccion(definiciones.enviarAlertaDePrueba);

export async function enviarAlertaDePrueba(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string; estado: EstadoCorreo; motivo: string | null }>> {
  return alertaDePrueba(entrada);
}

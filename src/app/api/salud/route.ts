import { db } from '@/server/db';
import { entorno } from '@/server/entorno';
import { registrarChequeoDelMonitor } from '@/server/monitor';
import { registro } from '@/server/registro';
import { revisarSalud, tokenDelMonitorValido } from '@/server/salud';

/**
 * `GET /api/salud`: 200 si la aplicación y la base responden, 503 si no. Con el token del monitor
 * (`Authorization: Bearer <MONITOR_TOKEN>`) también informa la base, la versión y el tiempo, y
 * guarda el minuto medido para la disponibilidad (K.14): esa escritura comprueba la base.
 */
export async function GET(peticion: Request): Promise<Response> {
  const instante = new Date();
  const delMonitor = tokenDelMonitorValido(
    peticion.headers.get('authorization'),
    entorno().MONITOR_TOKEN,
  );
  const { codigo, informe, falla } = await revisarSalud({
    comprobarBase: delMonitor
      ? () => registrarChequeoDelMonitor(instante)
      : () => db.$queryRaw`SELECT 1`,
    detallado: delMonitor,
    version: process.env.VERSION_DE_LA_APLICACION ?? 'desarrollo',
  });

  if (falla !== undefined) {
    registro.error({ err: falla }, 'La base de datos no respondió a la revisión de salud');
  }
  return Response.json(informe, { status: codigo, headers: { 'Cache-Control': 'no-store' } });
}

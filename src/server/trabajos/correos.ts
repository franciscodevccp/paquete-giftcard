import { resumenesDiarios } from '@/server/alertas/correos';
import { encolarCorreos, enviarCorreosPendientes } from '@/server/correo/bandeja';
import { registro } from '@/server/registro';
import { inicioDelDiaDe } from '@/lib/fechas';

import { inicioDeFranja, type TareaProgramada } from './tarea';

/**
 * Envío de los correos en cola (O.14; docs/07-arquitectura-y-stack.md, «Tareas en segundo plano»).
 * Los correos salen apenas se confirma la operación que los encola; esta tarea envía los que
 * quedaron pendientes: un error del proveedor que se puede reintentar, o un proceso que se detuvo
 * antes de enviarlos. El registro de la ejecución cuenta los que esperaban en la cola.
 */
export const envioDeCorreos: TareaProgramada = {
  nombre: 'correo.enviar',
  horario: '*/5 * * * *',
  descripcion: 'Envía los correos que esperan en la bandeja de salida (O.14).',
  franja: (instante) => inicioDeFranja(instante, 5),
  async ejecutar({ tx }) {
    return { enCola: await tx.correoEnviado.count({ where: { estado: 'EN_COLA' } }) };
  },
  async despues() {
    const resultado = await enviarCorreosPendientes();
    if (resultado.enviados + resultado.errores + resultado.enCola > 0) {
      registro.info({ tarea: 'correo.enviar', ...resultado }, 'Correos pendientes enviados');
    }
  },
};

/**
 * Resumen diario de alertas a las 08:00 de Chile (O.14): a quien lo eligió, un correo con sus alertas
 * activas de esos tipos. Se encolan en la transacción de la ejecución, una vez por día, y se envían
 * apenas se confirma.
 */
export const resumenDiarioDeAlertas: TareaProgramada = {
  nombre: 'correo.resumen_diario',
  horario: '0 8 * * *',
  descripcion: 'Envía el resumen diario de alertas a quien lo eligió (O.14).',
  franja: inicioDelDiaDe,
  // Recorre las alertas activas y puede encolar muchos correos.
  tiempoMaximo: 5 * 60_000,
  async ejecutar({ tx }) {
    const encolados = await encolarCorreos(tx, await resumenesDiarios(tx, new Date()));
    return { resumenes: encolados.length };
  },
  async despues() {
    await enviarCorreosPendientes();
  },
};

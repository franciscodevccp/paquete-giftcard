import { inicioDelDiaDe } from '@/lib/fechas';
import { verificarCadena } from '@/server/auditoria/cadena';
import { registro } from '@/server/registro';

import type { TareaProgramada } from './tarea';

/** Nombre de la tarea: la pantalla de la bitácora lee de `ejecucion_tarea` su último resultado. */
export const TAREA_DE_VERIFICACION_DE_LA_CADENA = 'auditoria.verificar_cadena';

/**
 * Verifica a diario la cadena de huellas de la bitácora (J.13, K.22; docs/08-seguridad.md, sección
 * 7). El resultado queda en `ejecucion_tarea`. Si la cadena está alterada, además escribe un error
 * en el registro del servidor; la alerta en la plataforma llega con T7.1. No escribe en la
 * bitácora: su resultado no es una acción de un usuario.
 */
export const verificacionDeLaCadena: TareaProgramada = {
  nombre: TAREA_DE_VERIFICACION_DE_LA_CADENA,
  horario: '30 1 * * *',
  descripcion: 'Verifica la cadena de huellas de la bitácora.',
  franja: inicioDelDiaDe,
  // Recorre toda la bitácora, de a mil eventos.
  tiempoMaximo: 10 * 60_000,
  async ejecutar({ tx }) {
    const resultado = await verificarCadena(tx);
    if (!resultado.integra) {
      registro.error(
        { verificacion: resultado },
        'La cadena de huellas de la bitácora está alterada',
      );
    }
    return resultado;
  },
};

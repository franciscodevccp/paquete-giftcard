import { registro } from '@/server/registro';
import { emitirDocumentosPendientes } from '@/server/servicios/documentos-generados';

import { inicioDeFranja, type TareaProgramada } from './tarea';

/**
 * Cuántos documentos de cada clase genera, como máximo, una ejecución: comprobantes de asignación,
 * actas de entrega y comprobantes de traspaso. Lo que exceda queda para la ejecución siguiente.
 */
export const DOCUMENTOS_POR_EJECUCION = 50;

/**
 * Reintento de los documentos pendientes (D.5, O.4; docs/05-reglas-de-negocio.md, sección 7): cada
 * 10 minutos genera los documentos en PDF que fallaron al confirmar su operación, o que faltan, sin
 * esperar a que se reinicie la plataforma. Corre fuera de la transacción de la ejecución, porque cada
 * documento guarda su archivo y su fila por separado. Se puede repetir: un documento que ya existe no
 * se genera de nuevo.
 */
export const reintentoDeDocumentos: TareaProgramada = {
  nombre: 'documentos.emitir_pendientes',
  horario: '*/10 * * * *',
  descripcion: 'Genera los documentos en PDF que fallaron o que faltan (D.5, O.4).',
  franja: (instante) => inicioDeFranja(instante, 10),
  ejecutar: () => Promise.resolve(null),
  async despues() {
    const resultado = await emitirDocumentosPendientes(DOCUMENTOS_POR_EJECUCION);
    if (resultado.emitidos + resultado.fallidos > 0) {
      registro.info(
        { tarea: 'documentos.emitir_pendientes', ...resultado },
        'Documentos pendientes generados',
      );
    }
  },
};

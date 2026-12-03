import type { EventoAuditoria } from '@/generated/prisma/client';
import type { ClienteDeTransaccion } from '@/server/acciones/cliente';

import { calcularHuella } from './huella';

/**
 * Verificación de la cadena de huellas de la bitácora (J.13, K.22; docs/08-seguridad.md, sección
 * 7). Recorre los eventos en orden y recalcula cada huella. La cadena está alterada si:
 *
 * - `HUELLA_ALTERADA`: un evento ya no coincide con su huella (alguien cambió sus datos).
 * - `ENLACE_ROTO`: la huella anterior de un evento no es la del evento previo (alguien borró o
 *   intercaló eventos, o reescribió las huellas desde ahí).
 * - `FINAL_DISTINTO`: el final no coincide con la punta de la cadena (alguien borró los últimos).
 */

export type MotivoDeAlteracion = 'HUELLA_ALTERADA' | 'ENLACE_ROTO' | 'FINAL_DISTINTO';

export type ResultadoDeVerificacion = {
  /** Eventos que cuadran, recorridos en orden hasta el final o hasta la alteración. */
  eventos: number;
  integra: boolean;
  motivo: MotivoDeAlteracion | null;
  /** Número del primer evento que no cuadra, o null si está íntegra o falla al final. */
  primerEventoAlterado: string | null;
  /** Huella del último evento que cuadra. */
  huellaFinal: string | null;
};

/** Eventos que se leen por vez. */
const TAMANO_DEL_LOTE = 1000;

type ClienteDeLectura = Pick<ClienteDeTransaccion, 'eventoAuditoria' | 'cadenaAuditoria'>;

export async function verificarCadena(cliente: ClienteDeLectura): Promise<ResultadoDeVerificacion> {
  // La punta se lee primero: los eventos que se confirmen mientras se recorre quedan después de
  // ella, porque se escriben en fila.
  const punta = await cliente.cadenaAuditoria.findUnique({ where: { id: 1 } });
  const esperados = Number(punta?.eventos ?? 0);

  let anterior: string | null = null;
  let contados = 0;
  let huellaEnLaPunta: string | null = null;
  let cursor: bigint | null = null;

  const alterada = (motivo: MotivoDeAlteracion, id: bigint | null): ResultadoDeVerificacion => ({
    eventos: contados,
    integra: false,
    motivo,
    primerEventoAlterado: id === null ? null : id.toString(),
    huellaFinal: anterior,
  });

  for (;;) {
    const lote: EventoAuditoria[] = await cliente.eventoAuditoria.findMany({
      where: cursor === null ? {} : { id: { gt: cursor } },
      orderBy: { id: 'asc' },
      take: TAMANO_DEL_LOTE,
    });

    for (const evento of lote) {
      if (evento.hashAnterior !== anterior) return alterada('ENLACE_ROTO', evento.id);
      if (calcularHuella(evento, evento.hashAnterior) !== evento.hash) {
        return alterada('HUELLA_ALTERADA', evento.id);
      }
      anterior = evento.hash;
      contados += 1;
      if (contados === esperados) huellaEnLaPunta = evento.hash;
    }

    const ultimo = lote.at(-1);
    if (!ultimo || lote.length < TAMANO_DEL_LOTE) break;
    cursor = ultimo.id;
  }

  if (contados < esperados || huellaEnLaPunta !== (punta?.ultimoHash ?? null)) {
    return alterada('FINAL_DISTINTO', null);
  }
  return {
    eventos: contados,
    integra: true,
    motivo: null,
    primerEventoAlterado: null,
    huellaFinal: anterior,
  };
}

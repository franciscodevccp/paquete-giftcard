import { formatearMonto } from '@/lib/formato';
import type { ContextoDeServicio } from '@/server/acciones/cliente';
import { ErrorNoEncontrado } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { estaEnAlcance } from '@/server/permisos/verificar';

import { tomarDestinoDelRespaldo } from './rendiciones';

/**
 * El registro que recibe un documento que carga una persona, con las reglas de la carga (T4.1,
 * T4.3): una tarjeta, o una rendición o uno de sus gastos. Lo usan la carga y, desde T8.2, la versión
 * nueva y la anulación de un documento. No carga la biblioteca de imágenes.
 */

const PERMISO: ClaveDePermiso = 'documentos.cargar';

/** El registro que recibe el documento: sus vínculos, su unidad y cómo lo nombra la bitácora. */
export type Destino = {
  vinculos: { tarjetaId: string } | { rendicionId: string; gastoId: string | null };
  /** Unidad que da el alcance del documento. */
  unidadId: string;
  /** Folio o identificador del registro, para la bitácora. */
  folio: string;
  /** «en la tarjeta GC-0001», «del gasto de $18.990 de la rendición REN-2026-000001». */
  donde: string;
  /** El documento en la descripción del evento: «el documento» o «el respaldo». */
  que: string;
  /** Lo mismo después de «de» (T8.2): «del documento» o «del respaldo». */
  delQue: string;
  datos: Record<string, string>;
};

/**
 * Una tarjeta (T4.1): `documentos.cargar` sobre la unidad que la custodia; fuera de ella, «no
 * encontrado». La anulación de uno de sus documentos (T8.2) pide `documentos.anular`.
 */
export async function destinoEnLaTarjeta(
  ctx: ContextoDeServicio,
  id: string,
  permiso: ClaveDePermiso = PERMISO,
): Promise<Destino> {
  const tarjeta = await ctx.tx.tarjeta.findUnique({
    where: { id },
    select: {
      id: true,
      identificador: true,
      unidadCustodiaId: true,
      unidadCustodia: { select: { ruta: true } },
    },
  });
  if (!tarjeta || !estaEnAlcance(ctx.usuario, permiso, tarjeta.unidadCustodia.ruta)) {
    throw new ErrorNoEncontrado(`Tarjeta ${id} inexistente o fuera del alcance de ${permiso}`);
  }
  return {
    vinculos: { tarjetaId: tarjeta.id },
    unidadId: tarjeta.unidadCustodiaId,
    folio: tarjeta.identificador,
    donde: `en la tarjeta ${tarjeta.identificador}`,
    que: 'el documento',
    delQue: 'del documento',
    datos: { identificador: tarjeta.identificador },
  };
}

/**
 * Un respaldo de la rendición o de uno de sus gastos (E.4, T4.3): lo carga quien rinde, en
 * borrador, con `documentos.cargar` sobre la unidad de la rendición (`tomarDestinoDelRespaldo`).
 */
export async function destinoEnLaRendicion(
  ctx: ContextoDeServicio,
  vinculo: 'RENDICION' | 'GASTO',
  id: string,
): Promise<Destino> {
  const destino = await tomarDestinoDelRespaldo(ctx, { vinculo, id }, PERMISO);
  const { gasto } = destino;
  return {
    vinculos: { rendicionId: destino.rendicionId, gastoId: destino.gastoId },
    unidadId: destino.unidadId,
    folio: destino.folio,
    donde: gasto
      ? `del gasto de ${formatearMonto(gasto.monto)} de la rendición ${destino.folio}`
      : `en la rendición ${destino.folio}`,
    que: 'el respaldo',
    delQue: 'del respaldo',
    datos: {
      folio: destino.folio,
      ...(gasto && { gasto: gasto.descripcion, monto: formatearMonto(gasto.monto) }),
    },
  };
}

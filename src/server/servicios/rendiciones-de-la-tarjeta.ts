import { ESTADOS_ABIERTOS } from '@/lib/rendiciones';
import type { ClienteDeTransaccion, ContextoDeServicio } from '@/server/acciones/cliente';
import { etiquetaInicial } from '@/server/configuracion/estados';
import { ErrorDeConflicto, ErrorDeNegocio } from '@/server/errores';

/**
 * Lo que las rendiciones de una tarjeta piden a las demás operaciones (supuestos de T4.2 en
 * docs/05-reglas-de-negocio.md). Está aparte del servicio de rendiciones para que la máquina de
 * estados de la tarjeta y la anulación de una asignación lo usen sin importarse entre sí.
 */

/** Etiqueta vigente de un estado de la rendición: el administrador la cambia (L.4). */
export async function etiquetaDeLaRendicion(
  tx: ClienteDeTransaccion,
  codigo: string,
): Promise<string> {
  const guardado = await tx.estadoConfig.findFirst({
    where: { entidad: 'RENDICION', codigo },
    select: { etiqueta: true },
  });
  return guardado?.etiqueta ?? etiquetaInicial('RENDICION', codigo);
}

/** Etiqueta vigente de un estado del gasto (L.4). */
export async function etiquetaDelGasto(tx: ClienteDeTransaccion, codigo: string): Promise<string> {
  const guardado = await tx.estadoConfig.findFirst({
    where: { entidad: 'GASTO', codigo },
    select: { etiqueta: true },
  });
  return guardado?.etiqueta ?? etiquetaInicial('GASTO', codigo);
}

/**
 * RN-06 y RN-33: una tarjeta con gastos no se anula, ni se anula la asignación que la entregó. Un
 * gasto cuenta si no está anulado: también uno rechazado, que deja un saldo por recuperar. Si la
 * tarjeta tiene una rendición en borrador sin gastos, se anula con ella, con el motivo indicado: así
 * no queda una rendición abierta (RN-47) sobre una tarjeta que ya no está a cargo de esa persona.
 *
 * Se llama dentro de la transacción de la anulación, antes de cambiar las tarjetas.
 */
export async function anularBorradoresAlAnular(
  ctx: ContextoDeServicio,
  tarjetas: readonly { id: string; identificador: string }[],
  { accion, motivo }: { accion: string; motivo: string },
  ahora: Date,
): Promise<void> {
  if (tarjetas.length === 0) return;
  const ids = tarjetas.map((tarjeta) => tarjeta.id);
  const identificador = (id: string) =>
    tarjetas.find((tarjeta) => tarjeta.id === id)?.identificador ?? id;

  const conGastos = await ctx.tx.gasto.findFirst({
    where: { tarjetaId: { in: ids }, estado: { not: 'ANULADO' } },
    select: { tarjetaId: true, rendicion: { select: { folio: true } } },
    orderBy: { creadoEn: 'asc' },
  });
  if (conGastos) {
    throw new ErrorDeNegocio(
      `La tarjeta ${identificador(conGastos.tarjetaId)} tiene gastos en la rendición ${conGastos.rendicion.folio}: no se puede ${accion}.`,
    );
  }

  const abiertas = await ctx.tx.rendicion.findMany({
    where: { tarjetaId: { in: ids }, estado: { in: [...ESTADOS_ABIERTOS] } },
    select: { id: true, folio: true, estado: true, version: true, tarjetaId: true },
    orderBy: { folio: 'asc' },
  });
  // Una rendición se envía con al menos un gasto (RN-43): sin gastos, solo puede estar en borrador.
  const enviada = abiertas.find((rendicion) => rendicion.estado !== 'BORRADOR');
  if (enviada) {
    throw new ErrorDeNegocio(
      `La tarjeta ${identificador(enviada.tarjetaId)} tiene la rendición ${enviada.folio} «${await etiquetaDeLaRendicion(ctx.tx, enviada.estado)}»: no se puede ${accion}.`,
    );
  }
  if (abiertas.length === 0) return;

  const [borrador, anulada] = [
    await etiquetaDeLaRendicion(ctx.tx, 'BORRADOR'),
    await etiquetaDeLaRendicion(ctx.tx, 'ANULADA'),
  ];
  for (const rendicion of abiertas) {
    const { count } = await ctx.tx.rendicion.updateMany({
      where: { id: rendicion.id, version: rendicion.version, estado: 'BORRADOR' },
      data: {
        estado: 'ANULADA',
        motivoAnulacion: motivo,
        anuladaEn: ahora,
        anuladaPorId: ctx.usuario.id,
        version: { increment: 1 },
      },
    });
    if (count === 0) {
      throw new ErrorDeConflicto(`Rendición ${rendicion.id}, versión ${rendicion.version}`);
    }
    ctx.anotarEvento({
      descripcion: `Anuló la rendición ${rendicion.folio} de la tarjeta ${identificador(rendicion.tarjetaId)}, en borrador y sin gastos, al ${accion}`,
      entidadTipo: 'Rendicion',
      entidadId: rendicion.id,
      entidadFolio: rendicion.folio,
      datosAntes: { estado: borrador },
      datosDespues: { estado: anulada, motivo },
    });
  }
}

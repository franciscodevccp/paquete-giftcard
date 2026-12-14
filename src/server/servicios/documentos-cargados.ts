import type { Prisma } from '@/generated/prisma/client';
import { claseDelDocumento, type AnulacionDeDocumento } from '@/lib/documentos';
import { ESTADOS_DE_DOCUMENTO } from '@/lib/repositorio-de-documentos';
import type { ContextoDeServicio } from '@/server/acciones/cliente';
import { documentosVisibles } from '@/server/consultas/visibilidad-de-documentos';
import { ErrorDeConflicto, ErrorDeNegocio, ErrorNoEncontrado } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';

import { destinoEnLaRendicion, destinoEnLaTarjeta, type Destino } from './destinos-de-documentos';

/**
 * Cambios que una persona hace a un documento que cargó una persona (T8.2: I.8, RN-101; docs/05,
 * sección 7): la versión nueva (`versiones-de-documentos.ts`) y la anulación. Valen para un documento
 * de una tarjeta, con el alcance de la unidad que la custodia, y para un respaldo de una rendición o
 * de uno de sus gastos, solo de quien rinde y en borrador, con las reglas de la carga
 * (`destinos-de-documentos.ts`). Un documento generado, el archivo original de un lote y un adjunto
 * de un ticket no cambian así. Ningún documento se borra.
 */

export const PERMISO_PARA_CARGAR: ClaveDePermiso = 'documentos.cargar';
const PERMISO_PARA_ANULAR: ClaveDePermiso = 'documentos.anular';

const SELECCION = {
  id: true,
  raizId: true,
  numeroVersion: true,
  estado: true,
  nombreOriginal: true,
  tipoDocumentalId: true,
  tipoDocumental: { select: { nombre: true } },
  plantilla: true,
  loteCargaId: true,
  ticketId: true,
  tarjetaId: true,
  rendicionId: true,
  gastoId: true,
} as const satisfies Prisma.DocumentoSelect;

export type DocumentoParaCambiar = Prisma.DocumentoGetPayload<{ select: typeof SELECCION }>;

/** El documento, o «no encontrado» si no existe. */
export async function leerDocumentoParaCambiar(
  ctx: ContextoDeServicio,
  id: string,
): Promise<DocumentoParaCambiar> {
  const documento = await ctx.tx.documento.findUnique({ where: { id }, select: SELECCION });
  if (!documento) throw new ErrorNoEncontrado(`Documento ${id} inexistente`);
  return documento;
}

function porQueNoCambia(documento: DocumentoParaCambiar): string {
  if (documento.plantilla) {
    return 'Este documento lo emitió la plataforma y describe su registro como se emitió: no recibe versiones nuevas ni se anula.';
  }
  if (documento.loteCargaId) {
    return 'El archivo original de una carga masiva es la evidencia de la carga: no recibe versiones nuevas ni se anula. Para dejar la carga sin efecto, anule el lote.';
  }
  return 'Este documento no recibe versiones nuevas ni se anula.';
}

/**
 * Rechaza un cambio que el documento no admite: si el usuario no lo ve con el permiso de la acción,
 * «no encontrado», igual que uno que no existe (RN-103); si lo ve, dice por qué.
 */
async function rechazar(
  ctx: ContextoDeServicio,
  documento: DocumentoParaCambiar,
  permiso: ClaveDePermiso,
  motivo: string,
): Promise<never> {
  const visibles = await ctx.tx.documento.count({
    where: { AND: [{ id: documento.id }, documentosVisibles(ctx.usuario, permiso)] },
  });
  if (visibles === 0) {
    throw new ErrorNoEncontrado(`Documento ${documento.id} fuera del alcance de ${permiso}`);
  }
  throw new ErrorDeNegocio(motivo);
}

/**
 * El registro del documento, con las reglas de su carga: el de una tarjeta, con `permisoEnLaTarjeta`
 * sobre la unidad que la custodia; un respaldo, solo de quien rinde, en borrador y con el gasto
 * registrado, con `documentos.cargar` sobre la unidad de la rendición, cuya versión aumenta.
 */
export async function destinoParaCambiar(
  ctx: ContextoDeServicio,
  documento: DocumentoParaCambiar,
  permisoEnLaTarjeta: ClaveDePermiso,
): Promise<Destino> {
  const clase = claseDelDocumento(documento);
  if (clase === 'TARJETA' && documento.tarjetaId) {
    return destinoEnLaTarjeta(ctx, documento.tarjetaId, permisoEnLaTarjeta);
  }
  if (clase === 'RESPALDO' && documento.rendicionId) {
    return documento.gastoId
      ? destinoEnLaRendicion(ctx, 'GASTO', documento.gastoId)
      : destinoEnLaRendicion(ctx, 'RENDICION', documento.rendicionId);
  }
  return rechazar(ctx, documento, permisoEnLaTarjeta, porQueNoCambia(documento));
}

/** Solo la versión vigente y no anulada recibe una versión nueva o se anula (RN-101). */
export async function exigirVigente(
  ctx: ContextoDeServicio,
  documento: DocumentoParaCambiar,
  cambio: 'VERSION' | 'ANULACION',
): Promise<void> {
  if (documento.estado === 'VIGENTE') return;
  const nombre = documento.nombreOriginal;
  if (documento.estado === 'ANULADO') {
    throw new ErrorDeNegocio(
      cambio === 'VERSION'
        ? `El documento «${nombre}» está anulado: ya no recibe versiones nuevas.`
        : `El documento «${nombre}» ya está anulado.`,
    );
  }
  const vigente = await ctx.tx.documento.findFirst({
    where: { raizId: documento.raizId, esVersionVigente: true },
    select: { numeroVersion: true },
  });
  throw new ErrorDeNegocio(
    `La versión ${documento.numeroVersion} de «${nombre}» ya fue reemplazada${vigente ? ` por la versión ${vigente.numeroVersion}` : ''}: abra la versión vigente.`,
  );
}

/**
 * Cambia el documento solo si sigue siendo la versión vigente y no está anulado: si otra persona lo
 * reemplazó o lo anuló mientras tanto, pide recargar. La fila queda tomada hasta confirmar.
 */
export async function cambiarSiSigueVigente(
  ctx: ContextoDeServicio,
  id: string,
  datos: Prisma.DocumentoUncheckedUpdateManyInput,
): Promise<void> {
  const { count } = await ctx.tx.documento.updateMany({
    where: { id, estado: 'VIGENTE', esVersionVigente: true },
    data: datos,
  });
  if (count === 0) throw new ErrorDeConflicto(`Documento ${id} reemplazado o anulado`);
}

/** Deja el documento «Anulado» con su motivo, quién y cuándo (RN-101), y anota el evento. */
async function anular(
  ctx: ContextoDeServicio,
  documento: DocumentoParaCambiar,
  destino: Destino,
  motivo: string,
  ahora: Date,
): Promise<{ id: string }> {
  await exigirVigente(ctx, documento, 'ANULACION');
  await cambiarSiSigueVigente(ctx, documento.id, {
    estado: 'ANULADO',
    motivoAnulacion: motivo,
    anuladoEn: ahora,
    anuladoPorId: ctx.usuario.id,
  });
  ctx.anotarEvento({
    descripcion: `Anuló ${destino.que} «${documento.nombreOriginal}» ${destino.donde}`,
    entidadTipo: 'Documento',
    entidadId: documento.id,
    entidadFolio: destino.folio,
    datosAntes: { estado: ESTADOS_DE_DOCUMENTO.VIGENTE.etiqueta },
    datosDespues: {
      estado: ESTADOS_DE_DOCUMENTO.ANULADO.etiqueta,
      motivo,
      documento: documento.nombreOriginal,
      tipoDocumental: documento.tipoDocumental.nombre,
      ...destino.datos,
    },
  });
  return { id: documento.id };
}

/**
 * «Anular» un documento de una tarjeta (RN-101): `documentos.anular` sobre la unidad que la custodia;
 * fuera de ella, «no encontrado». Queda «Anulado», en el repositorio y en su ficha.
 */
export async function anularDocumento(
  entrada: AnulacionDeDocumento,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<{ id: string }> {
  const documento = await leerDocumentoParaCambiar(ctx, entrada.documentoId);
  const clase = claseDelDocumento(documento);
  if (clase !== 'TARJETA') {
    return rechazar(
      ctx,
      documento,
      PERMISO_PARA_ANULAR,
      clase === 'RESPALDO'
        ? 'Un respaldo de una rendición lo anula quien rinde, mientras la rendición está en borrador.'
        : porQueNoCambia(documento),
    );
  }
  const destino = await destinoParaCambiar(ctx, documento, PERMISO_PARA_ANULAR);
  return anular(ctx, documento, destino, entrada.motivo, ahora);
}

/**
 * «Anular» un respaldo de una rendición o de uno de sus gastos (RN-101, supuesto de T8.2): solo
 * quien rinde, mientras la rendición está en borrador, con `documentos.cargar` sobre su unidad, como
 * la carga. Un respaldo anulado no cuenta entre los respaldos de su gasto.
 */
export async function anularRespaldo(
  entrada: AnulacionDeDocumento,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<{ id: string }> {
  const documento = await leerDocumentoParaCambiar(ctx, entrada.documentoId);
  const clase = claseDelDocumento(documento);
  if (clase !== 'RESPALDO') {
    return rechazar(
      ctx,
      documento,
      PERMISO_PARA_CARGAR,
      clase === 'TARJETA'
        ? 'Este documento no es un respaldo de una rendición: lo anula quien tiene el permiso para anular documentos.'
        : porQueNoCambia(documento),
    );
  }
  const destino = await destinoParaCambiar(ctx, documento, PERMISO_PARA_CARGAR);
  return anular(ctx, documento, destino, entrada.motivo, ahora);
}

import {
  NOMBRES_DEL_ORIGEN_DE_CARGA,
  TIPOS_DE_ARCHIVO,
  type CargaDeDocumento,
} from '@/lib/documentos';
import { formatearMonto } from '@/lib/formato';
import type { AdjuntoDeTicket } from '@/lib/tickets';
import type { ContextoDeServicio } from '@/server/acciones/cliente';
import { almacen, nuevaClaveDeAlmacen } from '@/server/almacenamiento';
import { exigirTopeDiarioDeSubidas } from '@/server/demo/topes';
import { ErrorDeValidacion, ErrorNoEncontrado } from '@/server/errores';
import { leerParametros } from '@/server/parametros';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { estaEnAlcance } from '@/server/permisos/verificar';

import { contenidoDe } from './archivos-de-carga';
import { prepararArchivo, type GiroDeFoto } from './archivos-de-documentos';
import { eliminarArchivoSuelto } from './archivos-sueltos';
import { exigirValorDeCatalogo } from './catalogos';
import { tomarDestinoDelRespaldo } from './rendiciones';
import { tomarTicketParaAdjuntar } from './tickets';

const PERMISO: ClaveDePermiso = 'documentos.cargar';

/** Tipos de documento que pone la plataforma: no se eligen al cargar un documento. */
const TIPOS_DE_LA_PLATAFORMA = new Set(['ARCHIVO_DE_CARGA', 'ADJUNTO_DE_TICKET']);

/** El registro que recibe el documento: sus vínculos, su unidad y cómo lo nombra la bitácora. */
type Destino = {
  vinculos:
    { tarjetaId: string } | { rendicionId: string; gastoId: string | null } | { ticketId: string };
  /** Unidad que da el alcance del documento. */
  unidadId: string;
  /** Folio o identificador del registro, para la bitácora. */
  folio: string;
  /** «en la tarjeta GC-0001», «del gasto de $18.990 de la rendición REN-2026-000001», «en el ticket …». */
  donde: string;
  /** El documento en la descripción del evento: «el documento», «el respaldo» o «el adjunto». */
  que: string;
  datos: Record<string, string>;
};

/**
 * Una tarjeta (T4.1): `documentos.cargar` sobre la unidad que la custodia; fuera de ella, «no
 * encontrado».
 */
async function destinoEnLaTarjeta(ctx: ContextoDeServicio, id: string): Promise<Destino> {
  const tarjeta = await ctx.tx.tarjeta.findUnique({
    where: { id },
    select: {
      id: true,
      identificador: true,
      unidadCustodiaId: true,
      unidadCustodia: { select: { ruta: true } },
    },
  });
  if (!tarjeta || !estaEnAlcance(ctx.usuario, PERMISO, tarjeta.unidadCustodia.ruta)) {
    throw new ErrorNoEncontrado(`Tarjeta ${id} inexistente o fuera del alcance de ${PERMISO}`);
  }
  return {
    vinculos: { tarjetaId: tarjeta.id },
    unidadId: tarjeta.unidadCustodiaId,
    folio: tarjeta.identificador,
    donde: `en la tarjeta ${tarjeta.identificador}`,
    que: 'el documento',
    datos: { identificador: tarjeta.identificador },
  };
}

/**
 * Un respaldo de la rendición o de uno de sus gastos (E.4, T4.3): lo carga quien rinde, en
 * borrador, con `documentos.cargar` sobre la unidad de la rendición (`tomarDestinoDelRespaldo`).
 */
async function destinoEnLaRendicion(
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
    datos: {
      folio: destino.folio,
      ...(gasto && { gasto: gasto.descripcion, monto: formatearMonto(gasto.monto) }),
    },
  };
}

/**
 * Un adjunto de un ticket (K.4): lo adjuntan quien registró el ticket y soporte con
 * `soporte.gestionar` sobre su unidad, mientras no está cerrado (`tomarTicketParaAdjuntar`). Es de
 * la unidad del ticket.
 */
async function destinoEnElTicket(ctx: ContextoDeServicio, id: string): Promise<Destino> {
  const ticket = await tomarTicketParaAdjuntar(ctx, id);
  return {
    vinculos: { ticketId: ticket.id },
    unidadId: ticket.unidadId,
    folio: ticket.folio,
    donde: `en el ticket ${ticket.folio}`,
    que: 'el adjunto',
    datos: { folio: ticket.folio },
  };
}

/**
 * «Cargar documento» (E.4, E.5, I.5; RN-97 a RN-102; docs/05-reglas-de-negocio.md, sección 7), en
 * una tarjeta (T4.1) o como respaldo de una rendición o de uno de sus gastos (T4.3). El tipo de
 * documento es un valor activo de su catálogo, salvo los que pone la plataforma: «Archivo de carga»,
 * de los lotes, y «Adjunto de ticket», de los tickets. Los adjuntos de un ticket se cargan con
 * `adjuntarAlTicket`.
 */
export async function cargarDocumento(
  entrada: CargaDeDocumento,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<{ id: string }> {
  const destino =
    entrada.vinculo === 'TARJETA'
      ? await destinoEnLaTarjeta(ctx, entrada.vinculoId)
      : await destinoEnLaRendicion(ctx, entrada.vinculo, entrada.vinculoId);

  const tipo = await exigirValorDeCatalogo(ctx.tx, {
    clave: 'TIPO_DOCUMENTAL',
    id: entrada.tipoDocumentalId,
    campo: 'tipoDocumentalId',
  });
  if (TIPOS_DE_LA_PLATAFORMA.has(tipo.codigo)) {
    throw new ErrorDeValidacion({ tipoDocumentalId: ['Elija un valor de la lista.'] });
  }
  return guardarDocumento(entrada, destino, tipo, ctx, ahora);
}

/**
 * «Adjuntar archivos» a un ticket (K.4; supuestos de K.4 en docs/05-reglas-de-negocio.md, sección
 * 9): el archivo pasa las comprobaciones de cualquier documento y queda con el tipo «Adjunto de
 * ticket», que es de la plataforma y no se desactiva.
 */
export async function adjuntarAlTicket(
  entrada: AdjuntoDeTicket,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<{ id: string }> {
  const destino = await destinoEnElTicket(ctx, entrada.vinculoId);
  const tipo = await ctx.tx.itemCatalogo.findFirstOrThrow({
    where: { catalogo: { clave: 'TIPO_DOCUMENTAL' }, codigo: 'ADJUNTO_DE_TICKET' },
    select: { id: true, nombre: true },
  });
  return guardarDocumento(entrada, destino, tipo, ctx, ahora);
}

/**
 * Guarda el archivo como documento del registro (RN-97 a RN-102). El archivo se comprueba por su
 * contenido, las imágenes se guardan sin metadatos y con el giro que pidió la persona (O.5), y la
 * huella es la del archivo guardado. El documento nace «Vigente», como versión 1 de sí mismo.
 *
 * El archivo se guarda dentro de la operación: si la transacción no se confirma, el cliente de
 * acciones lo borra del almacén, porque nunca llegó a ser un documento.
 */
async function guardarDocumento(
  entrada: Pick<CargaDeDocumento, 'archivo' | 'origen' | 'giro'>,
  destino: Destino,
  tipo: { id: string; nombre: string },
  ctx: ContextoDeServicio,
  ahora: Date,
): Promise<{ id: string }> {
  const { 'documento.tamano_max_mb': maximoMb } = await leerParametros(
    ['documento.tamano_max_mb'],
    ctx.tx,
  );
  const giro = Number(entrada.giro) as GiroDeFoto;
  const archivo = await prepararArchivo(await contenidoDe(entrada.archivo), maximoMb, { giro });
  await exigirTopeDiarioDeSubidas(ctx.tx, archivo.tamanoBytes, ahora);

  const clave = nuevaClaveDeAlmacen(ahora);
  const documento = await ctx.tx.documento.create({
    data: {
      tipoDocumentalId: tipo.id,
      origen: entrada.origen,
      nombreOriginal: archivo.nombre,
      mime: archivo.mime,
      tamanoBytes: archivo.tamanoBytes,
      sha256: archivo.sha256,
      claveAlmacen: clave,
      ...destino.vinculos,
      unidadId: destino.unidadId,
      subidoPorId: ctx.usuario.id,
      subidoEn: ahora,
    },
    select: { id: true },
  });
  ctx.alDeshacer?.(() => eliminarArchivoSuelto(clave));
  await almacen().guardar(clave, archivo.contenido);

  ctx.anotarEvento({
    descripcion: `Cargó ${destino.que} «${archivo.nombre}» (${tipo.nombre}) ${destino.donde}`,
    entidadTipo: 'Documento',
    entidadId: documento.id,
    entidadFolio: destino.folio,
    datosDespues: {
      documento: archivo.nombre,
      tipoDocumental: tipo.nombre,
      ...destino.datos,
      tipoDeArchivo: TIPOS_DE_ARCHIVO[archivo.mime].nombre,
      tamanoEnBytes: archivo.tamanoBytes,
      sha256: archivo.sha256,
      origenDelArchivo: NOMBRES_DEL_ORIGEN_DE_CARGA[entrada.origen],
      ...(giro !== 0 && { giroDeLaFoto: `${giro}°` }),
    },
  });
  return { id: documento.id };
}

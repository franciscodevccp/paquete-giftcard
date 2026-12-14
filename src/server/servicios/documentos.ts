import {
  nombreParaDescargar,
  normalizarCodigoDeVerificacion,
  PLANTILLAS_DE_DOCUMENTO,
  type ContenidoDeDocumento,
  type PlantillaDeDocumento,
  type VerificacionDeDocumento,
} from '@/lib/documentos';
import { TONOS_DE_ESTADO, type TonoDeEstado } from '@/lib/estados';
import { ESTADOS_DE_TRASPASO } from '@/lib/traspasos';
import type { ContextoDeServicio } from '@/server/acciones/cliente';
import { almacen } from '@/server/almacenamiento';
import { ESTADOS_INICIALES } from '@/server/configuracion/estados';
import { tarjetasVisibles } from '@/server/consultas/visibilidad-de-tarjetas';
import { ErrorDeNegocio, ErrorNoEncontrado } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { huellaDelArchivo, huellaDelContenido } from '@/server/pdf/autenticidad';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { estaEnAlcance } from '@/server/permisos/verificar';
import { registro } from '@/server/registro';

import { puedeVerElTicket } from './tickets';

/**
 * Vista previa, descarga y verificación de los documentos (RN-103; docs/05-reglas-de-negocio.md,
 * sección 7). Un documento se ve con `documentos.ver` y se descarga con `documentos.descargar`, con
 * alcance sobre su registro, como el registro mismo: el que genera la plataforma, sobre la unidad de
 * origen o la de destino de su asignación o su traspaso, o la de su rendición; el de una tarjeta, sobre una unidad que ve
 * la tarjeta; el archivo original de un lote, sobre la unidad del lote. Fuera de alcance, «no
 * encontrado», igual que un documento o un código que no existe. Antes de entregar un archivo se
 * compara con su huella. Cada vista previa, descarga y verificación deja su evento.
 */

export type EstadoDelRegistro = { etiqueta: string; tono: TonoDeEstado };

export type RegistroDelDocumento = {
  tipo: 'Asignacion' | 'Traspaso' | 'Rendicion';
  id: string;
  folio: string;
  estado: EstadoDelRegistro;
  /** Pantalla del registro: `/asignaciones/<id>`, `/asignaciones/traspasos/<id>` o `/rendiciones/<id>`. */
  ruta: string;
};

type DocumentoEncontrado = {
  id: string;
  plantilla: PlantillaDeDocumento;
  nombreOriginal: string;
  mime: string;
  tamanoBytes: number;
  sha256: string;
  claveAlmacen: string;
  codigoVerificacion: string;
  contenido: unknown;
  huellaContenido: string;
  subidoEn: Date;
  registro: RegistroDelDocumento;
  /** Rutas de la unidad de origen y la de destino del registro, para comprobar el alcance. */
  rutas: string[];
};

const esTono = (color: string): color is TonoDeEstado =>
  (TONOS_DE_ESTADO as readonly string[]).includes(color);

/** Etiqueta vigente de un estado de la asignación o de la rendición, como la muestran sus pantallas. */
async function estadoConfigurado(
  ctx: ContextoDeServicio,
  entidad: 'ASIGNACION' | 'RENDICION',
  codigo: string,
): Promise<EstadoDelRegistro> {
  const guardado = await ctx.tx.estadoConfig.findFirst({
    where: { entidad, codigo },
    select: { etiqueta: true, color: true },
  });
  if (guardado) {
    return {
      etiqueta: guardado.etiqueta,
      tono: esTono(guardado.color) ? guardado.color : 'neutro',
    };
  }
  const inicial = ESTADOS_INICIALES[entidad].find((estado) => estado.codigo === codigo);
  return { etiqueta: inicial?.etiqueta ?? codigo, tono: inicial?.color ?? 'neutro' };
}

function estadoDelTraspaso(codigo: string): EstadoDelRegistro {
  const estado = ESTADOS_DE_TRASPASO[codigo as keyof typeof ESTADOS_DE_TRASPASO];
  return estado ?? { etiqueta: codigo, tono: 'neutro' };
}

/**
 * Un documento generado por la plataforma, con su registro y las rutas de sus unidades, o null.
 * Las consultas van una tras otra, en la transacción de la acción.
 */
async function buscarDocumento(
  ctx: ContextoDeServicio,
  donde: { id: string } | { codigoVerificacion: string },
): Promise<DocumentoEncontrado | null> {
  const documento = await ctx.tx.documento.findUnique({
    where: donde,
    select: {
      id: true,
      plantilla: true,
      nombreOriginal: true,
      mime: true,
      tamanoBytes: true,
      sha256: true,
      claveAlmacen: true,
      codigoVerificacion: true,
      contenido: true,
      huellaContenido: true,
      subidoEn: true,
      asignacionId: true,
      traspasoId: true,
      rendicionId: true,
    },
  });
  // Hasta T8.1, solo los documentos que genera la plataforma.
  const { plantilla, codigoVerificacion, huellaContenido } = documento ?? {};
  if (!documento || !plantilla || !codigoVerificacion || !huellaContenido) return null;

  const seleccion = {
    id: true,
    folio: true,
    estado: true,
    unidadOrigen: { select: { ruta: true } },
    unidadDestino: { select: { ruta: true } },
  } as const;
  let registroDelDocumento: RegistroDelDocumento;
  let rutas: string[];
  if (documento.asignacionId) {
    const asignacion = await ctx.tx.asignacion.findUniqueOrThrow({
      where: { id: documento.asignacionId },
      select: seleccion,
    });
    registroDelDocumento = {
      tipo: 'Asignacion',
      id: asignacion.id,
      folio: asignacion.folio,
      estado: await estadoConfigurado(ctx, 'ASIGNACION', asignacion.estado),
      ruta: `/asignaciones/${asignacion.id}`,
    };
    rutas = [asignacion.unidadOrigen.ruta, asignacion.unidadDestino.ruta];
  } else if (documento.traspasoId) {
    const traspaso = await ctx.tx.traspaso.findUniqueOrThrow({
      where: { id: documento.traspasoId },
      select: seleccion,
    });
    registroDelDocumento = {
      tipo: 'Traspaso',
      id: traspaso.id,
      folio: traspaso.folio,
      estado: estadoDelTraspaso(traspaso.estado),
      ruta: `/asignaciones/traspasos/${traspaso.id}`,
    };
    rutas = [traspaso.unidadOrigen.ruta, traspaso.unidadDestino.ruta];
  } else if (documento.rendicionId) {
    // El comprobante de rendición enviada (T4.4): la unidad de la rendición.
    const rendicion = await ctx.tx.rendicion.findUniqueOrThrow({
      where: { id: documento.rendicionId },
      select: { id: true, folio: true, estado: true, unidad: { select: { ruta: true } } },
    });
    registroDelDocumento = {
      tipo: 'Rendicion',
      id: rendicion.id,
      folio: rendicion.folio,
      estado: await estadoConfigurado(ctx, 'RENDICION', rendicion.estado),
      ruta: `/rendiciones/${rendicion.id}`,
    };
    rutas = [rendicion.unidad.ruta];
  } else {
    return null;
  }
  return {
    ...documento,
    plantilla,
    codigoVerificacion,
    huellaContenido,
    registro: registroDelDocumento,
    rutas,
  };
}

/** Si el usuario tiene el permiso con alcance sobre la unidad de origen o la de destino. */
function documentoEnAlcance(
  usuario: ContextoDeUsuario,
  permiso: ClaveDePermiso,
  documento: Pick<DocumentoEncontrado, 'rutas'>,
): boolean {
  return documento.rutas.some((ruta) => estaEnAlcance(usuario, permiso, ruta));
}

/** El documento, si existe y el usuario tiene el permiso sobre su registro; si no, «no encontrado». */
async function exigirDocumento(
  ctx: ContextoDeServicio,
  permiso: ClaveDePermiso,
  donde: { id: string } | { codigoVerificacion: string },
): Promise<DocumentoEncontrado> {
  const documento = await buscarDocumento(ctx, donde);
  if (!documento || !documentoEnAlcance(ctx.usuario, permiso, documento)) {
    throw new ErrorNoEncontrado(
      `Documento ${'id' in donde ? donde.id : donde.codigoVerificacion} inexistente o fuera de alcance`,
    );
  }
  return documento;
}

/** «el comprobante de asignación ASG-2026-000001», para los eventos. */
const elDocumento = (documento: DocumentoEncontrado) =>
  `el ${PLANTILLAS_DE_DOCUMENTO[documento.plantilla].titulo.toLowerCase()} ${documento.registro.folio}`;

/** Un documento por entregar: su archivo y lo que dice su evento. */
type DocumentoParaEntregar = {
  id: string;
  nombreOriginal: string;
  mime: string;
  sha256: string;
  claveAlmacen: string;
  /** «el comprobante de asignación ASG-2026-000001», «el documento «boleta.jpg» de la tarjeta …». */
  descripcion: string;
  /** Folio o identificador del registro, para la bitácora. */
  folio: string | null;
  datos: Record<string, unknown>;
};

/**
 * Por dónde se pide un archivo: con las acciones de los documentos (`documentos.ver` y
 * `documentos.descargar`), o con las de los adjuntos de un ticket (`soporte.crear_ticket`, K.4).
 */
type Via = 'DOCUMENTOS' | 'TICKETS';

/**
 * Cualquier documento, si existe y el usuario tiene el permiso sobre su registro; si no, «no
 * encontrado» (RN-103). Un adjunto de un ticket se entrega solo por la vía de los tickets, y esa vía
 * entrega solo adjuntos (K.4). Las consultas van una tras otra, en la transacción de la acción.
 */
async function exigirDocumentoParaEntregar(
  ctx: ContextoDeServicio,
  permiso: ClaveDePermiso,
  id: string,
  via: Via,
): Promise<DocumentoParaEntregar> {
  const noEncontrado = () =>
    new ErrorNoEncontrado(`Documento ${id} inexistente o fuera del alcance de ${permiso}`);
  const documento = await ctx.tx.documento.findUnique({
    where: { id },
    select: {
      id: true,
      nombreOriginal: true,
      mime: true,
      sha256: true,
      claveAlmacen: true,
      plantilla: true,
      tarjetaId: true,
      loteCargaId: true,
      rendicionId: true,
      gastoId: true,
      ticketId: true,
      tipoDocumental: { select: { nombre: true } },
    },
  });
  if (!documento || (documento.ticketId !== null) !== (via === 'TICKETS')) throw noEncontrado();
  const { nombreOriginal, tipoDocumental } = documento;
  const archivo = {
    id: documento.id,
    nombreOriginal,
    mime: documento.mime,
    sha256: documento.sha256,
    claveAlmacen: documento.claveAlmacen,
  };

  // Adjunto de un ticket (K.4): quien ve el ticket.
  if (documento.ticketId) {
    const ticket = await ctx.tx.ticket.findUniqueOrThrow({
      where: { id: documento.ticketId },
      select: { folio: true, creadoPorId: true, unidad: { select: { ruta: true } } },
    });
    if (!puedeVerElTicket(ctx.usuario, ticket)) throw noEncontrado();
    return {
      ...archivo,
      descripcion: `el adjunto «${nombreOriginal}» del ticket ${ticket.folio}`,
      folio: ticket.folio,
      datos: {
        documento: nombreOriginal,
        tipoDocumental: tipoDocumental.nombre,
        folio: ticket.folio,
      },
    };
  }

  // Generado por la plataforma: el alcance de su asignación o de su traspaso.
  if (documento.plantilla) {
    const generado = await exigirDocumento(ctx, permiso, { id });
    return {
      ...archivo,
      descripcion: elDocumento(generado),
      folio: generado.registro.folio,
      datos: {
        documento: PLANTILLAS_DE_DOCUMENTO[generado.plantilla].titulo,
        codigoDeVerificacion: generado.codigoVerificacion,
      },
    };
  }

  // Cargado en una tarjeta: quien ve la tarjeta, también una unidad que la custodió antes.
  if (documento.tarjetaId) {
    const tarjeta = await ctx.tx.tarjeta.findFirst({
      where: { AND: [{ id: documento.tarjetaId }, tarjetasVisibles(ctx.usuario, permiso)] },
      select: { identificador: true },
    });
    if (!tarjeta) throw noEncontrado();
    return {
      ...archivo,
      descripcion: `el documento «${nombreOriginal}» de la tarjeta ${tarjeta.identificador}`,
      folio: tarjeta.identificador,
      datos: {
        documento: nombreOriginal,
        tipoDocumental: tipoDocumental.nombre,
        identificador: tarjeta.identificador,
      },
    };
  }

  // Respaldo de una rendición o de uno de sus gastos (T4.3): la unidad de la rendición.
  if (documento.rendicionId) {
    const rendicion = await ctx.tx.rendicion.findUniqueOrThrow({
      where: { id: documento.rendicionId },
      select: { folio: true, unidad: { select: { ruta: true } } },
    });
    if (!estaEnAlcance(ctx.usuario, permiso, rendicion.unidad.ruta)) throw noEncontrado();
    return {
      ...archivo,
      descripcion: `el respaldo «${nombreOriginal}» ${documento.gastoId ? 'de un gasto ' : ''}de la rendición ${rendicion.folio}`,
      folio: rendicion.folio,
      datos: {
        documento: nombreOriginal,
        tipoDocumental: tipoDocumental.nombre,
        folio: rendicion.folio,
      },
    };
  }

  // Archivo original de un lote de carga: la unidad del lote.
  if (documento.loteCargaId) {
    const lote = await ctx.tx.loteCarga.findUniqueOrThrow({
      where: { id: documento.loteCargaId },
      select: { unidad: { select: { ruta: true } } },
    });
    if (!estaEnAlcance(ctx.usuario, permiso, lote.unidad.ruta)) throw noEncontrado();
    return {
      ...archivo,
      descripcion: `el archivo original «${nombreOriginal}» de un lote de carga`,
      folio: null,
      datos: { documento: nombreOriginal, tipoDocumental: tipoDocumental.nombre },
    };
  }

  throw noEncontrado();
}

/**
 * El archivo del documento, si coincide con la huella que se registró al guardarlo (RN-100). Si no,
 * no se entrega y queda en el registro del servidor.
 */
async function archivoIntegro(documento: DocumentoParaEntregar): Promise<Uint8Array> {
  const contenido = await almacen().leer(documento.claveAlmacen);
  if (huellaDelArchivo(contenido) !== documento.sha256) {
    registro.error(
      { documentoId: documento.id },
      'El archivo de un documento no coincide con su huella',
    );
    throw new ErrorDeNegocio(
      'El archivo del documento no coincide con el que se guardó. Escriba a soporte e indique el código de referencia.',
      `Huella distinta en el documento ${documento.id}`,
    );
  }
  return contenido;
}

export type DocumentoDescargado = { nombre: string; mime: string; contenido: Uint8Array };

/** Entrega el archivo, comprobado con su huella, y anota el evento. */
async function entregar(
  ctx: ContextoDeServicio,
  permiso: ClaveDePermiso,
  id: string,
  verbo: 'Descargó' | 'Vio',
  via: Via = 'DOCUMENTOS',
): Promise<DocumentoDescargado> {
  const documento = await exigirDocumentoParaEntregar(ctx, permiso, id, via);
  const contenido = await archivoIntegro(documento);
  ctx.anotarEvento({
    descripcion: `${verbo} ${documento.descripcion}`,
    entidadTipo: 'Documento',
    entidadId: documento.id,
    ...(documento.folio ? { entidadFolio: documento.folio } : {}),
    datosDespues: documento.datos,
  });
  return {
    nombre: nombreParaDescargar(documento.nombreOriginal, documento.mime),
    mime: documento.mime,
    contenido,
  };
}

/** «Descargar» un documento (RN-103): exige `documentos.descargar` sobre su registro. */
export async function descargarDocumento(
  { id }: { id: string },
  ctx: ContextoDeServicio,
): Promise<DocumentoDescargado> {
  return entregar(ctx, 'documentos.descargar', id, 'Descargó');
}

/**
 * Vista previa de un documento (RN-103): exige `documentos.ver` sobre su registro. El archivo se
 * muestra en la página en lugar de descargarse.
 */
export async function verDocumento(
  { id }: { id: string },
  ctx: ContextoDeServicio,
): Promise<DocumentoDescargado> {
  return entregar(ctx, 'documentos.ver', id, 'Vio');
}

/**
 * Vista previa de un adjunto de un ticket (K.4): con `soporte.crear_ticket`, quien ve el ticket. Las
 * acciones de los documentos no lo entregan.
 */
export async function verAdjuntoDeTicket(
  { id }: { id: string },
  ctx: ContextoDeServicio,
): Promise<DocumentoDescargado> {
  return entregar(ctx, 'soporte.crear_ticket', id, 'Vio', 'TICKETS');
}

/** «Descargar» un adjunto de un ticket (K.4): con `soporte.crear_ticket`, quien ve el ticket. */
export async function descargarAdjuntoDeTicket(
  { id }: { id: string },
  ctx: ContextoDeServicio,
): Promise<DocumentoDescargado> {
  return entregar(ctx, 'soporte.crear_ticket', id, 'Descargó', 'TICKETS');
}

/** Si el archivo guardado coincide con su huella, o si no se pudo leer del almacén. */
export type EstadoDelArchivo = 'COINCIDE' | 'NO_COINCIDE' | 'NO_DISPONIBLE';

export type DocumentoVerificado = {
  /** El contenido y el archivo coinciden con las huellas que se registraron al emitirlo. */
  autentico: boolean;
  contenidoIntegro: boolean;
  archivo: EstadoDelArchivo;
  documento: {
    id: string;
    titulo: string;
    folio: string;
    codigo: string;
    emitidoEn: Date;
    emisor: string;
    huellaContenido: string;
    sha256: string;
    tamanoBytes: number;
  };
  /** Los textos del documento, como se guardaron al emitirlo. */
  contenido: ContenidoDeDocumento;
  registro: RegistroDelDocumento;
  /** El usuario puede descargarlo: tiene `documentos.descargar` sobre el registro. */
  descargar: boolean;
};

/**
 * «Verificar» un código (O.4): exige `documentos.ver` sobre el registro del documento. Confirma que
 * es auténtico si la huella de su contenido y la de su archivo coinciden con las registradas.
 */
export async function verificarDocumento(
  entrada: VerificacionDeDocumento,
  ctx: ContextoDeServicio,
): Promise<DocumentoVerificado> {
  const codigo = normalizarCodigoDeVerificacion(entrada.codigo);
  if (!codigo) throw new ErrorNoEncontrado('Código de verificación inválido');
  const documento = await exigirDocumento(ctx, 'documentos.ver', { codigoVerificacion: codigo });

  const contenidoIntegro = huellaDelContenido(documento.contenido) === documento.huellaContenido;
  let archivo: EstadoDelArchivo;
  try {
    const guardado = await almacen().leer(documento.claveAlmacen);
    archivo = huellaDelArchivo(guardado) === documento.sha256 ? 'COINCIDE' : 'NO_COINCIDE';
  } catch (error) {
    registro.error({ err: error, documentoId: documento.id }, 'No se pudo leer un documento');
    archivo = 'NO_DISPONIBLE';
  }
  const autentico = contenidoIntegro && archivo === 'COINCIDE';
  if (!autentico) {
    registro.error(
      { documentoId: documento.id, contenidoIntegro, archivo },
      'Un documento no coincide con sus huellas',
    );
  }

  ctx.anotarEvento({
    descripcion: `Verificó ${elDocumento(documento)}: ${autentico ? 'auténtico' : 'no coincide con sus huellas'}`,
    entidadTipo: 'Documento',
    entidadId: documento.id,
    entidadFolio: documento.registro.folio,
    datosDespues: {
      documento: PLANTILLAS_DE_DOCUMENTO[documento.plantilla].titulo,
      codigoDeVerificacion: codigo,
      verificacion: autentico ? 'Auténtico' : 'No coincide con sus huellas',
    },
  });

  const contenido = documento.contenido as ContenidoDeDocumento;
  return {
    autentico,
    contenidoIntegro,
    archivo,
    documento: {
      id: documento.id,
      titulo: PLANTILLAS_DE_DOCUMENTO[documento.plantilla].titulo,
      folio: documento.registro.folio,
      codigo,
      emitidoEn: documento.subidoEn,
      emisor: contenido.emisor,
      huellaContenido: documento.huellaContenido,
      sha256: documento.sha256,
      tamanoBytes: documento.tamanoBytes,
    },
    contenido,
    registro: documento.registro,
    descargar: documentoEnAlcance(ctx.usuario, 'documentos.descargar', documento),
  };
}

import {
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
import { ErrorDeNegocio, ErrorNoEncontrado } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { huellaDelArchivo, huellaDelContenido } from '@/server/pdf/autenticidad';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { estaEnAlcance } from '@/server/permisos/verificar';
import { registro } from '@/server/registro';

/**
 * Descarga y verificación de los documentos que genera la plataforma (O.4, RN-103;
 * docs/05-reglas-de-negocio.md, sección 7). Un documento se ve y se descarga con el permiso de
 * documentos y alcance sobre la unidad de origen o la de destino de su registro, como el registro
 * mismo. Fuera de alcance, «no encontrado», igual que un código que no existe. Cada descarga y cada
 * verificación dejan su evento.
 */

export type EstadoDelRegistro = { etiqueta: string; tono: TonoDeEstado };

export type RegistroDelDocumento = {
  tipo: 'Asignacion' | 'Traspaso';
  id: string;
  folio: string;
  estado: EstadoDelRegistro;
  /** Pantalla del registro: `/asignaciones/<id>` o `/asignaciones/traspasos/<id>`. */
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

/** Etiqueta vigente de un estado de la asignación, como la muestran sus pantallas. */
async function estadoDeLaAsignacion(
  ctx: ContextoDeServicio,
  codigo: string,
): Promise<EstadoDelRegistro> {
  const guardado = await ctx.tx.estadoConfig.findFirst({
    where: { entidad: 'ASIGNACION', codigo },
    select: { etiqueta: true, color: true },
  });
  if (guardado) {
    return {
      etiqueta: guardado.etiqueta,
      tono: esTono(guardado.color) ? guardado.color : 'neutro',
    };
  }
  const inicial = ESTADOS_INICIALES.ASIGNACION.find((estado) => estado.codigo === codigo);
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
      estado: await estadoDeLaAsignacion(ctx, asignacion.estado),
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

export type DocumentoDescargado = { nombre: string; mime: string; contenido: Uint8Array };

/**
 * «Descargar» un documento (RN-103): exige `documentos.descargar` sobre su registro. El archivo debe
 * coincidir con la huella que se registró al emitirlo: si no, la descarga se rechaza y queda en el
 * registro del servidor.
 */
export async function descargarDocumento(
  { id }: { id: string },
  ctx: ContextoDeServicio,
): Promise<DocumentoDescargado> {
  const documento = await exigirDocumento(ctx, 'documentos.descargar', { id });
  const contenido = await almacen().leer(documento.claveAlmacen);
  if (huellaDelArchivo(contenido) !== documento.sha256) {
    registro.error({ documentoId: id }, 'El archivo de un documento no coincide con su huella');
    throw new ErrorDeNegocio(
      'El archivo del documento no coincide con el que emitió la plataforma. Escriba a soporte e indique el código de referencia.',
      `Huella distinta en el documento ${id}`,
    );
  }
  ctx.anotarEvento({
    descripcion: `Descargó ${elDocumento(documento)}`,
    entidadTipo: 'Documento',
    entidadId: documento.id,
    entidadFolio: documento.registro.folio,
    datosDespues: {
      documento: PLANTILLAS_DE_DOCUMENTO[documento.plantilla].titulo,
      codigoDeVerificacion: documento.codigoVerificacion,
    },
  });
  return { nombre: documento.nombreOriginal, mime: documento.mime, contenido };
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

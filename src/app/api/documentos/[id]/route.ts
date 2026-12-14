import {
  descargarAdjuntoDeTicket,
  descargarDocumento,
  verAdjuntoDeTicket,
  verDocumento,
} from '@/server/acciones/descargas';
import {
  descargaDeArchivo,
  pedidaDesdeOtroSitio,
  respuestaDeOtroSitio,
  respuestaDeRechazo,
  vistaPreviaDeArchivo,
} from '@/server/exportaciones/respuesta';

/**
 * `GET /api/documentos/<id>`: el archivo de un documento (RN-103). Sin más, como descarga, con
 * `documentos.descargar`; con `?vista`, como vista previa en el navegador, con `documentos.ver`. Con
 * `?adjunto`, el de un adjunto de un ticket (K.4), con `soporte.crear_ticket` y para quien ve el
 * ticket. La acción comprueba sesión, permiso, alcance sobre el registro del documento y la huella
 * del archivo, y deja su evento; aquí se entrega el archivo.
 */
export async function GET(
  peticion: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const consulta = new URL(peticion.url).searchParams;
  const vista = consulta.has('vista');
  const adjunto = consulta.has('adjunto');
  if (pedidaDesdeOtroSitio(peticion)) {
    return respuestaDeOtroSitio(vista ? 'La vista previa' : 'La descarga');
  }
  const { id } = await params;
  const ver = adjunto ? verAdjuntoDeTicket : verDocumento;
  const descargar = adjunto ? descargarAdjuntoDeTicket : descargarDocumento;
  const resultado = vista ? await ver({ id }) : await descargar({ id });
  if (!resultado.ok) return respuestaDeRechazo(resultado.error);

  const { contenido, nombre, mime } = resultado.datos;
  const entregar = vista ? vistaPreviaDeArchivo : descargaDeArchivo;
  return entregar(new Uint8Array(contenido), nombre, mime);
}

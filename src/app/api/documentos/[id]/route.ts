import { descargarDocumento, verDocumento } from '@/server/acciones/descargas';
import {
  descargaDeArchivo,
  pedidaDesdeOtroSitio,
  respuestaDeOtroSitio,
  respuestaDeRechazo,
  vistaPreviaDeArchivo,
} from '@/server/exportaciones/respuesta';

/**
 * `GET /api/documentos/<id>`: el archivo de un documento (RN-103). Sin más, como descarga, con
 * `documentos.descargar`; con `?vista`, como vista previa en el navegador, con `documentos.ver`. La
 * acción comprueba sesión, permiso, alcance sobre el registro del documento y la huella del archivo,
 * y deja su evento; aquí se entrega el archivo.
 */
export async function GET(
  peticion: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const vista = new URL(peticion.url).searchParams.has('vista');
  if (pedidaDesdeOtroSitio(peticion)) {
    return respuestaDeOtroSitio(vista ? 'La vista previa' : 'La descarga');
  }
  const { id } = await params;
  const resultado = vista ? await verDocumento({ id }) : await descargarDocumento({ id });
  if (!resultado.ok) return respuestaDeRechazo(resultado.error);

  const { contenido, nombre, mime } = resultado.datos;
  const entregar = vista ? vistaPreviaDeArchivo : descargaDeArchivo;
  return entregar(new Uint8Array(contenido), nombre, mime);
}

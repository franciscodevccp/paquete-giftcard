import { descargarDocumento } from '@/server/acciones/descargas';
import {
  descargaDeArchivo,
  pedidaDesdeOtroSitio,
  respuestaDeOtroSitio,
  respuestaDeRechazo,
} from '@/server/exportaciones/respuesta';

/**
 * `GET /api/documentos/<id>`: el PDF de un documento que generó la plataforma (O.4, D.5, RN-103).
 * La acción comprueba sesión, permiso, alcance y la huella del archivo, y deja el evento
 * `DESCARGAR`; aquí se entrega el archivo.
 */
export async function GET(
  peticion: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  if (pedidaDesdeOtroSitio(peticion)) return respuestaDeOtroSitio('La descarga');
  const { id } = await params;
  const resultado = await descargarDocumento({ id });
  if (!resultado.ok) return respuestaDeRechazo(resultado.error);

  const { contenido, nombre, mime } = resultado.datos;
  return descargaDeArchivo(new Uint8Array(contenido), nombre, mime);
}

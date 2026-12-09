import { descargarInformeDeDisponibilidad } from '@/server/acciones/descargas';
import {
  descargaDeArchivo,
  pedidaDesdeOtroSitio,
  respuestaDeOtroSitio,
  respuestaDeRechazo,
} from '@/server/exportaciones/respuesta';

/**
 * `GET /api/disponibilidad/<id>`: el informe mensual de disponibilidad en PDF (K.15). La acción
 * comprueba sesión, `soporte.crear_ticket` y la huella del contenido, y deja su evento; aquí se
 * entrega el archivo.
 */
export async function GET(
  peticion: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  if (pedidaDesdeOtroSitio(peticion)) return respuestaDeOtroSitio('La descarga');
  const { id } = await params;
  const resultado = await descargarInformeDeDisponibilidad({ id });
  if (!resultado.ok) return respuestaDeRechazo(resultado.error);

  const { contenido, nombre, mime } = resultado.datos;
  return descargaDeArchivo(new Uint8Array(contenido), nombre, mime);
}

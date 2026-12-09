import { exportarReporte } from '@/server/acciones/exportaciones';
import { entorno } from '@/server/entorno';
import { archivoDelReporte } from '@/server/exportaciones/reportes';
import {
  descargaDeArchivo,
  pedidaDesdeOtroSitio,
  respuestaDeOtroSitio,
  respuestaDeRechazo,
} from '@/server/exportaciones/respuesta';

/**
 * `GET /api/exportaciones/reportes/<reporte>/<excel|pdf>?<parámetros>`: el reporte en Excel (H.12)
 * o en PDF (H.13), con los mismos parámetros, el mismo orden y los mismos totales de la pantalla
 * (RN-126, RN-127). La acción comprueba sesión, permisos, alcance y límite, valida el formato, lee
 * las filas y deja el evento `EXPORTAR` (RN-128); aquí se arma el archivo.
 */
export async function GET(
  peticion: Request,
  { params }: { params: Promise<{ reporte: string; formato: string }> },
): Promise<Response> {
  if (pedidaDesdeOtroSitio(peticion)) return respuestaDeOtroSitio();
  const { reporte, formato } = await params;
  const parametros = Object.fromEntries(new URL(peticion.url).searchParams);
  const resultado = await exportarReporte({ reporte, formato, parametros });
  if (!resultado.ok) return respuestaDeRechazo(resultado.error);

  const { archivo, nombre, mime } = await archivoDelReporte(resultado.datos, {
    demo: entorno().ENTORNO === 'demo',
  });
  return descargaDeArchivo(archivo, nombre, mime);
}

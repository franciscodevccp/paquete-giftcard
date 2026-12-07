import { descargarPlantillaDeTarjetas } from '@/server/acciones/plantillas';
import { armarPlantillaDeTarjetas } from '@/server/exportaciones/plantillas';
import {
  descargaDeExcel,
  pedidaDesdeOtroSitio,
  respuestaDeOtroSitio,
  respuestaDeRechazo,
} from '@/server/exportaciones/respuesta';
import { leerParametrosDeCarga } from '@/server/parametros';

/**
 * `GET /api/plantillas/carga-de-tarjetas`: la plantilla de la carga masiva de tarjetas (C.2, RN-19).
 * La acción comprueba la sesión y el permiso, y deja el evento; aquí se arma el archivo.
 */
export async function GET(peticion: Request): Promise<Response> {
  if (pedidaDesdeOtroSitio(peticion)) return respuestaDeOtroSitio();
  const resultado = await descargarPlantillaDeTarjetas({});
  if (!resultado.ok) return respuestaDeRechazo(resultado.error);

  const { maxFilas } = await leerParametrosDeCarga();
  const archivo = await armarPlantillaDeTarjetas(maxFilas);
  return descargaDeExcel(archivo, 'plantilla-carga-de-tarjetas.xlsx');
}

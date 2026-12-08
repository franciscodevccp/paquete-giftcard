import { exportarTarjetas } from '@/server/acciones/exportaciones';
import { COLUMNAS_DE_TARJETAS } from '@/server/exportaciones/columnas';
import { armarExcel } from '@/server/exportaciones/excel';
import {
  descargaDeExcel,
  nombreDeArchivo,
  pedidaDesdeOtroSitio,
  respuestaDeOtroSitio,
  respuestaDeRechazo,
} from '@/server/exportaciones/respuesta';

/**
 * `GET /api/exportaciones/tarjetas?<filtros>`: el listado de tarjetas en Excel (C.8, RN-127), con
 * los mismos filtros y el mismo orden de la pantalla. La acción comprueba sesión, permisos, alcance
 * y límite, lee las filas y deja el evento `EXPORTAR`; aquí se arma el archivo.
 */
export async function GET(peticion: Request): Promise<Response> {
  if (pedidaDesdeOtroSitio(peticion)) return respuestaDeOtroSitio();
  const filtros = Object.fromEntries(new URL(peticion.url).searchParams);
  const resultado = await exportarTarjetas(filtros);
  if (!resultado.ok) return respuestaDeRechazo(resultado.error);

  const { encabezado, filas } = resultado.datos;
  const archivo = await armarExcel('Listado de tarjetas', encabezado, COLUMNAS_DE_TARJETAS, filas);
  return descargaDeExcel(archivo, nombreDeArchivo('tarjetas', encabezado.emitidoEn));
}

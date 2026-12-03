import { exportarAccesos } from '@/server/acciones/exportaciones';
import { COLUMNAS_DE_ACCESOS } from '@/server/exportaciones/columnas';
import { armarExcel } from '@/server/exportaciones/excel';
import {
  descargaDeExcel,
  nombreDeArchivo,
  pedidaDesdeOtroSitio,
  respuestaDeOtroSitio,
  respuestaDeRechazo,
} from '@/server/exportaciones/respuesta';

/**
 * `GET /api/exportaciones/accesos?<filtros>`: el registro de accesos en Excel (B.3), con los mismos
 * filtros de la pantalla. La acción comprueba sesión, permisos y límite, lee las filas y deja el
 * evento `EXPORTAR`; aquí se arma el archivo.
 */
export async function GET(peticion: Request): Promise<Response> {
  if (pedidaDesdeOtroSitio(peticion)) return respuestaDeOtroSitio();
  const filtros = Object.fromEntries(new URL(peticion.url).searchParams);
  const resultado = await exportarAccesos(filtros);
  if (!resultado.ok) return respuestaDeRechazo(resultado.error);

  const { encabezado, filas } = resultado.datos;
  const archivo = await armarExcel('Registro de accesos', encabezado, COLUMNAS_DE_ACCESOS, filas);
  return descargaDeExcel(archivo, nombreDeArchivo('accesos', encabezado.emitidoEn));
}

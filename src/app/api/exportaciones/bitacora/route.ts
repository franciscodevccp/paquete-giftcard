import { exportarBitacora } from '@/server/acciones/exportaciones';
import { COLUMNAS_DE_LA_BITACORA } from '@/server/exportaciones/columnas';
import { armarExcel } from '@/server/exportaciones/excel';
import {
  descargaDeExcel,
  nombreDeArchivo,
  pedidaDesdeOtroSitio,
  respuestaDeOtroSitio,
  respuestaDeRechazo,
} from '@/server/exportaciones/respuesta';

/**
 * `GET /api/exportaciones/bitacora?<filtros>`: la bitácora de auditoría en Excel (B.4), con los
 * mismos filtros de la pantalla. La acción comprueba sesión, permisos y límite, lee las filas y deja
 * el evento `EXPORTAR`; aquí se arma el archivo.
 */
export async function GET(peticion: Request): Promise<Response> {
  if (pedidaDesdeOtroSitio(peticion)) return respuestaDeOtroSitio();
  const filtros = Object.fromEntries(new URL(peticion.url).searchParams);
  const resultado = await exportarBitacora(filtros);
  if (!resultado.ok) return respuestaDeRechazo(resultado.error);

  const { encabezado, filas } = resultado.datos;
  const archivo = await armarExcel(
    'Bitácora de auditoría',
    encabezado,
    COLUMNAS_DE_LA_BITACORA,
    filas,
  );
  return descargaDeExcel(archivo, nombreDeArchivo('bitacora', encabezado.emitidoEn));
}

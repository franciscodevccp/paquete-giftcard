import { resumenDeNotificaciones } from '@/server/consultas/alertas';
import { pedidaDesdeOtroSitio, respuestaDeOtroSitio } from '@/server/exportaciones/respuesta';
import { obtenerContextoDeUsuario } from '@/server/sesion';

/** Respuesta personal: ni el navegador ni un intermediario la guardan. */
const SIN_GUARDAR = { 'Cache-Control': 'no-store' };

/**
 * `GET /api/notificaciones`: lo que muestra la campana de la barra superior (T7.2, I.1), para
 * actualizarla al navegar y al abrirla sin recargar la página. Exige sesión y `alertas.ver`, y
 * responde solo las notificaciones del usuario.
 */
export async function GET(peticion: Request): Promise<Response> {
  if (pedidaDesdeOtroSitio(peticion)) return respuestaDeOtroSitio('La consulta');
  const usuario = await obtenerContextoDeUsuario();
  if (!usuario) {
    return Response.json(
      { mensaje: 'Su sesión terminó. Ingrese nuevamente.' },
      { status: 401, headers: SIN_GUARDAR },
    );
  }
  const resumen = await resumenDeNotificaciones(usuario);
  if (!resumen) {
    return Response.json(
      { mensaje: 'No tiene permiso para esta acción.' },
      { status: 403, headers: SIN_GUARDAR },
    );
  }
  return Response.json(resumen, { headers: SIN_GUARDAR });
}

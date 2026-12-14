import type { ErrorDeRespuesta, ResultadoDeAccion } from '@/server/errores';

function mensajeDelRechazo(error: ErrorDeRespuesta): string {
  const delCampo = error.campos ? Object.values(error.campos).flat()[0] : undefined;
  if (delCampo) return delCampo;
  return error.tipo === 'ERROR_INTERNO'
    ? `${error.mensaje} Código: ${error.codigo}.`
    : error.mensaje;
}

/**
 * Envía un adjunto de un ticket (K.4) a `POST /api/documentos`, que comprueba la sesión, el permiso,
 * el ticket y el contenido del archivo. Devuelve el rechazo para mostrarlo, o null si quedó adjunto.
 */
export async function enviarAdjunto(archivo: File, ticketId: string): Promise<string | null> {
  const formulario = new FormData();
  formulario.set('archivo', archivo);
  formulario.set('vinculo', 'TICKET');
  formulario.set('vinculoId', ticketId);
  formulario.set('origen', 'CARGA');
  let respuesta: Response;
  try {
    respuesta = await fetch('/api/documentos', { method: 'POST', body: formulario });
  } catch {
    return 'No se pudo enviar el archivo: revise su conexión e intente de nuevo.';
  }
  if (!respuesta.headers.get('content-type')?.includes('application/json')) {
    // Un rechazo que no viene de la plataforma, como el límite de tamaño del servidor web.
    return respuesta.status === 413
      ? 'El archivo pesa más de lo que admite la plataforma. Elija uno más liviano.'
      : 'No se pudo guardar el archivo. Intente de nuevo.';
  }
  const resultado = (await respuesta.json()) as ResultadoDeAccion<{ id: string }>;
  return resultado.ok ? null : mensajeDelRechazo(resultado.error);
}

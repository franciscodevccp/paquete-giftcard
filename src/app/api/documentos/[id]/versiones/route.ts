import { nuevaVersionDeDocumento } from '@/server/acciones/cargas';
import { PARAMETROS } from '@/server/configuracion/parametros';
import { generarCodigoDeReferencia } from '@/server/errores';
import {
  pedidaDesdeOtroSitio,
  respuestaDeOtroSitio,
  resultadoEnJson,
} from '@/server/exportaciones/respuesta';
import { registro } from '@/server/registro';

/**
 * El cuerpo más grande que se lee, como en `POST /api/documentos`: el archivo más pesado que admite
 * el parámetro `documento.tamano_max_mb` en su valor máximo, más los demás campos del formulario. El
 * tamaño que rige lo comprueba después el servicio, con el valor vigente del parámetro.
 */
const CUERPO_MAXIMO = PARAMETROS['documento.tamano_max_mb'].maximo * 1024 * 1024 + 64 * 1024;

/** Un rechazo antes de llamar a la acción, con la misma forma que el de una acción. */
function rechazo(estado: number, mensaje: string, detalle: string): Response {
  const codigo = generarCodigoDeReferencia();
  registro.info(
    { codigo, modulo: 'documentos', accion: 'NUEVA_VERSION', detalle },
    'Versión nueva de un documento rechazada antes de leerla',
  );
  return resultadoEnJson(
    { ok: false, error: { tipo: 'VALIDACION', mensaje, codigo } },
    { error: estado },
  );
}

const texto = (valor: FormDataEntryValue | null) => (typeof valor === 'string' ? valor : undefined);

/**
 * `POST /api/documentos/[id]/versiones`: carga una versión nueva del documento (I.8, RN-101, T8.2).
 * Recibe un formulario `multipart` con `archivo`, `motivo` y, si la foto viene de la cámara, `origen`
 * (`CAMARA`) y `giro` (0, 90, 180 o 270 grados), y responde en JSON el resultado de la acción, con el
 * estado HTTP de su error. Va por una ruta y no por una acción de servidor por el tamaño del archivo,
 * como la carga. Una petición sin largo, o más grande que el máximo, se rechaza antes de leerla.
 */
export async function POST(
  peticion: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  if (pedidaDesdeOtroSitio(peticion)) return respuestaDeOtroSitio('La carga de documentos');

  const largo = Number(peticion.headers.get('content-length') ?? Number.NaN);
  if (!Number.isFinite(largo) || largo > CUERPO_MAXIMO) {
    return rechazo(
      413,
      'El archivo pesa más de lo que admite la plataforma. Elija uno más liviano.',
      `Content-Length ${Number.isFinite(largo) ? largo : 'ausente'}`,
    );
  }

  let formulario: FormData;
  try {
    formulario = await peticion.formData();
  } catch {
    return rechazo(
      400,
      'No se pudo leer el archivo enviado. Vuelva a intentarlo.',
      'Formulario ilegible',
    );
  }

  const { id } = await params;
  const resultado = await nuevaVersionDeDocumento({
    documentoId: id,
    archivo: formulario.get('archivo'),
    motivo: texto(formulario.get('motivo')),
    origen: texto(formulario.get('origen')) ?? 'CARGA',
    giro: texto(formulario.get('giro')),
  });
  return resultadoEnJson(resultado, { exito: 201 });
}

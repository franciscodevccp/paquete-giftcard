import { ultimoReinicioDeLaDemo } from '@/lib/demo';
import { formatearEntero } from '@/lib/formato';
import type { ClienteDeTransaccion } from '@/server/acciones/cliente';
import { entorno } from '@/server/entorno';
import { ErrorDeNegocio } from '@/server/errores';

/**
 * Topes de la DEMO (T14.2; docs/08-seguridad.md, secciones 9 y 12). Son variables de entorno del
 * servidor y no parámetros: la cuenta de administración de la DEMO es pública y podría subirlos.
 */

/** Tope diario de subidas, en MB, si el servidor no fija `DEMO_TOPE_SUBIDAS_MB_DIA`. */
export const TOPE_DE_SUBIDAS_INICIAL_MB = 1024;

const UN_MB = 1024 * 1024;

/**
 * En la DEMO, rechaza un archivo que haría pasar lo subido por todos los usuarios juntos desde el
 * último reinicio de las 03:00 sobre el tope diario: el reinicio borra esos archivos, así que en el
 * disco del servidor, que es compartido, nunca hay más que un tope. Cuenta los documentos cargados
 * desde el equipo o la cámara y los archivos originales de los lotes de carga, no los que genera la
 * plataforma. Fuera de la DEMO no hace nada.
 */
export async function exigirTopeDiarioDeSubidas(
  tx: ClienteDeTransaccion,
  bytes: number,
  ahora: Date,
): Promise<void> {
  const { ENTORNO, DEMO_TOPE_SUBIDAS_MB_DIA } = entorno();
  if (ENTORNO !== 'demo') return;
  const topeMb = DEMO_TOPE_SUBIDAS_MB_DIA ?? TOPE_DE_SUBIDAS_INICIAL_MB;
  const { _sum } = await tx.documento.aggregate({
    where: {
      origen: { in: ['CARGA', 'CAMARA'] },
      subidoEn: { gte: ultimoReinicioDeLaDemo(ahora) },
    },
    _sum: { tamanoBytes: true },
  });
  if ((_sum.tamanoBytes ?? 0) + bytes > topeMb * UN_MB) {
    throw new ErrorDeNegocio(
      `La DEMO llegó a su tope diario de archivos subidos (${formatearEntero(topeMb)} MB entre todos los usuarios). Se podrá volver a subir después del reinicio de las 03:00.`,
    );
  }
}

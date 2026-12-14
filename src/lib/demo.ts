import type { Metadata, MetadataRoute } from 'next';

import { diaEnChile, inicioDelDiaDe, leerFechaYHoraDeChile, type Dia } from '@/lib/fechas';

/**
 * Señales visibles de la DEMO (T14.2; docs/09-datos-demo.md, «Señales visibles», y
 * docs/08-seguridad.md, sección 12). Las decide el ambiente (`ENTORNO`), que se lee al iniciar el
 * servidor y no al construir la imagen.
 */

type Ambiente = 'desarrollo' | 'demo' | 'produccion';

/** Leyenda de la franja permanente de la DEMO. */
export const LEYENDA_DE_LA_DEMO = 'Ambiente de demostración con datos ficticios';

/** Hora de Chile del reinicio diario de la DEMO (docs/09-datos-demo.md, «Reinicio diario»). */
export const HORA_DEL_REINICIO = '03:00';

/** Instante de la hora del reinicio en un día de Chile. */
function reinicioDelDia({ anio, mes, dia }: Dia): Date {
  const dos = (numero: number) => String(numero).padStart(2, '0');
  const fecha = `${anio}-${dos(mes)}-${dos(dia)}`;
  const instante = leerFechaYHoraDeChile(`${fecha}T${HORA_DEL_REINICIO}`);
  if (!instante) throw new Error(`El ${fecha} no tiene la hora del reinicio`);
  return instante;
}

/**
 * El último reinicio diario programado que no es posterior a `ahora`: las 03:00 de Chile de hoy o,
 * antes de esa hora, las de ayer. Desde ahí cuentan los topes de la DEMO.
 */
export function ultimoReinicioDeLaDemo(ahora: Date): Date {
  const deHoy = reinicioDelDia(diaEnChile(ahora));
  if (deHoy.getTime() <= ahora.getTime()) return deHoy;
  return reinicioDelDia(diaEnChile(new Date(inicioDelDiaDe(ahora).getTime() - 1)));
}

/** Aviso de la pantalla de ingreso de la DEMO. */
export const AVISO_DEL_REINICIO = `Los datos de demostración se restablecen cada día a las ${HORA_DEL_REINICIO}`;

/** Cabecera `X-Robots-Tag` de cada pantalla de la DEMO. */
export const INDICACION_A_LOS_BUSCADORES = 'noindex, nofollow';

/**
 * `robots.txt`: en la DEMO no permite nada. Fuera de ella no restringe nada, como si el archivo no
 * existiera: las pantallas de la plataforma exigen sesión de todos modos.
 */
export function reglasDeRobots(ambiente: Ambiente): MetadataRoute.Robots {
  return ambiente === 'demo'
    ? { rules: { userAgent: '*', disallow: '/' } }
    : { rules: { userAgent: '*', allow: '/' } };
}

/** `<meta name="robots">` de cada página: en la DEMO, que no se indexe ni se sigan sus enlaces. */
export function robotsDeLaPagina(ambiente: Ambiente): Metadata['robots'] {
  return ambiente === 'demo' ? { index: false, follow: false } : undefined;
}

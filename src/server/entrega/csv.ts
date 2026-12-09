/**
 * CSV de la entrega de información (K.24, K.25, K.27): RFC 4180, en UTF-8 sin BOM, separado por comas
 * y con CRLF al final de cada línea. Un valor nulo queda vacío y sin comillas, y un texto vacío va
 * entre comillas, como en `COPY ... CSV` de PostgreSQL: así se carga sin perder la diferencia.
 */

import { ZONA_HORARIA } from '@/lib/formato';

/**
 * Con qué empieza una fórmula, como en las exportaciones a Excel (src/server/exportaciones/excel.ts):
 * un texto así lleva un apóstrofo delante (docs/08-seguridad.md, sección 4), salvo que se pidan los
 * valores exactos.
 */
const INICIO_DE_FORMULA = /^[=+\-@\t\r]/;

/** Un campo con estos caracteres va entre comillas. */
const ESPECIALES = /[",\r\n]/;

export const FIN_DE_LINEA = '\r\n';

export function neutralizarFormula(texto: string): string {
  return INICIO_DE_FORMULA.test(texto) ? `'${texto}` : texto;
}

export function campoCsv(valor: string | null): string {
  if (valor === null) return '';
  if (valor === '' || ESPECIALES.test(valor)) return `"${valor.replaceAll('"', '""')}"`;
  return valor;
}

export function lineaCsv(valores: readonly (string | null)[]): string {
  return `${valores.map(campoCsv).join(',')}${FIN_DE_LINEA}`;
}

/** Una línea de un CSV para personas: todos sus textos se neutralizan. */
export function lineaCsvNeutralizada(valores: readonly (string | null)[]): string {
  return lineaCsv(valores.map((valor) => (valor === null ? null : neutralizarFormula(valor))));
}

const FECHA_Y_HORA_DE_CHILE = new Intl.DateTimeFormat('es-CL', {
  timeZone: ZONA_HORARIA,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function partesEnChile(instante: Date): Record<string, string> {
  return Object.fromEntries(
    FECHA_Y_HORA_DE_CHILE.formatToParts(instante).map(({ type, value }) => [type, value]),
  );
}

/** Fecha y hora de Chile con segundos, `dd-mm-aaaa hh:mm:ss`, como se muestran en la plataforma. */
export function fechaHoraDeChile(instante: Date): string {
  const { day, month, year, hour, minute, second } = partesEnChile(instante);
  return `${day}-${month}-${year} ${hour}:${minute}:${second}`;
}

/** Marca para el nombre de la carpeta del paquete: `aaaa-mm-dd-hhmm`, en hora de Chile. */
export function marcaDeChile(instante: Date): string {
  const { day, month, year, hour, minute } = partesEnChile(instante);
  return `${year}-${month}-${day}-${hour}${minute}`;
}

import type { Prisma } from '@/generated/prisma/client';
import { leerDia, periodoEnChile, type Dia } from '@/lib/fechas';
import {
  leerParametrosDeListado,
  type ConfiguracionDeListado,
  type ParametrosDeBusqueda,
  type ParametrosDeListado,
  type TipoDeFiltro,
} from '@/lib/listados';
import { CODIGOS_DE_REGION } from '@/lib/regiones';
import { aFechaSinHora } from '@/lib/tarjetas';

import type { FiltroDelReporte, Reporte } from './definicion';

/**
 * Parámetros de un reporte en la URL (T9.1; docs/06-modulos-y-pantallas.md, «10. Reportes»): el
 * período, la región y la unidad, que tienen todos (RN-125; H.8, H.9 y H.10), los filtros propios
 * del reporte, el orden y la página. Se validan con Zod contra una lista cerrada, como los de un
 * listado (docs/08-seguridad.md, sección 4): un valor desconocido se descarta y nunca llega a la
 * consulta.
 */

/** Los parámetros que tienen todos los reportes. */
export const PARAMETROS_COMUNES = {
  /** Días de Chile, «aaaa-mm-dd», sobre la fecha de referencia del reporte. */
  desde: 'dia',
  hasta: 'dia',
  region: CODIGOS_DE_REGION,
  /** La unidad elegida y las que dependen de ella. */
  unidad: 'identificador',
} as const satisfies Record<string, TipoDeFiltro>;

/** Los parámetros leídos de la URL. La búsqueda (`q`) no se usa: los reportes no la tienen. */
export type ParametrosDeReporte = ParametrosDeListado<string, string>;

function tipoDelFiltro(filtro: FiltroDelReporte): TipoDeFiltro {
  switch (filtro.tipo) {
    case 'lista':
      return filtro.valores;
    case 'registro':
      return 'identificador';
    case 'texto':
      return 'texto';
  }
}

/** Las listas cerradas del reporte: las columnas por las que se ordena y los valores de sus filtros. */
export function configuracionDeParametros(
  reporte: Reporte,
): ConfiguracionDeListado<string, string> {
  const [primera, ...resto] = reporte.columnas
    .filter((columna) => columna.ordenable)
    .map((columna) => columna.clave);
  // `definirReporte` ya exige una columna ordenable: es el orden por defecto.
  if (primera === undefined) throw new Error(`El reporte «${reporte.clave}» no se puede ordenar.`);
  return {
    ordenes: [primera, ...resto],
    ordenPorDefecto: reporte.ordenPorDefecto.clave,
    direccionPorDefecto: reporte.ordenPorDefecto.direccion,
    filtros: {
      ...PARAMETROS_COMUNES,
      ...Object.fromEntries(reporte.filtros.map((filtro) => [filtro.clave, tipoDelFiltro(filtro)])),
    },
  };
}

/** Lee y valida los parámetros del reporte. Lo desconocido o inválido toma el valor por defecto. */
export function leerParametrosDeReporte(
  busqueda: ParametrosDeBusqueda,
  reporte: Reporte,
): ParametrosDeReporte {
  return leerParametrosDeListado(busqueda, configuracionDeParametros(reporte));
}

/** «Desde» es posterior a «Hasta»: el reporte no se calcula, y la pantalla lo explica. */
export function periodoInvertido(filtros: Readonly<Partial<Record<string, string>>>): boolean {
  const { desde, hasta } = filtros;
  // Los dos ya son días válidos, «aaaa-mm-dd»: como texto se ordenan igual que como fechas.
  return Boolean(desde && hasta && desde > hasta);
}

/**
 * El período sobre la fecha de referencia, con los dos días incluidos. Una fecha sin hora se
 * compara con el día mismo; un instante, con el día de Chile en que ocurrió, desde su inicio hasta
 * el inicio del día siguiente. Sin días elegidos, no filtra.
 */
export function filtroDelPeriodo(
  tipo: 'dia' | 'instante',
  desde?: string,
  hasta?: string,
): Prisma.DateTimeFilter | undefined {
  if (!desde && !hasta) return undefined;
  if (tipo === 'instante') return periodoEnChile(desde, hasta);
  return {
    ...(desde ? { gte: aFechaSinHora(desde) } : {}),
    ...(hasta ? { lte: aFechaSinHora(hasta) } : {}),
  };
}

/** Los días elegidos, para los reportes que arman una fila por mes. */
export function diasDelPeriodo(
  desde?: string,
  hasta?: string,
): { desde: Dia | null; hasta: Dia | null } {
  return { desde: desde ? leerDia(desde) : null, hasta: hasta ? leerDia(hasta) : null };
}

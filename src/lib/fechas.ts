import { ZONA_HORARIA } from './formato';

/**
 * Días en hora de Chile (CLAUDE.md, regla 10). Las fechas se guardan en UTC, pero un día de Chile
 * no dura siempre 24 horas: Chile continental cambia de hora a medianoche, así que el domingo del
 * cambio de septiembre empieza a la 01:00 y el sábado del cambio de abril dura 25 horas. Estas
 * funciones toman el desfase de la base de zonas horarias del sistema, sin suponerlo fijo.
 */

/** Un día del calendario: año, mes (1 a 12) y día del mes. */
export type Dia = { anio: number; mes: number; dia: number };

const relojDeChile = new Intl.DateTimeFormat('en-US', {
  timeZone: ZONA_HORARIA,
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
  hourCycle: 'h23',
});

const UN_DIA = 24 * 60 * 60 * 1000;

/** Fecha y hora que marca un reloj de Chile en un instante, como si fueran UTC (en milisegundos). */
function relojEnChile(instante: Date): number {
  const partes: Record<string, number> = {};
  for (const parte of relojDeChile.formatToParts(instante)) {
    if (parte.type !== 'literal') partes[parte.type] = Number(parte.value);
  }
  return Date.UTC(
    partes.year ?? 0,
    (partes.month ?? 1) - 1,
    partes.day ?? 1,
    partes.hour ?? 0,
    partes.minute ?? 0,
    partes.second ?? 0,
    instante.getUTCMilliseconds(),
  );
}

/** Desfase de Chile respecto de UTC en un instante, en milisegundos (por ejemplo, −3 horas). */
function desfaseDeChile(instante: Date): number {
  return relojEnChile(instante) - instante.getTime();
}

/** Día de Chile al que pertenece un instante. */
export function diaEnChile(instante: Date): Dia {
  const reloj = new Date(relojEnChile(instante));
  return { anio: reloj.getUTCFullYear(), mes: reloj.getUTCMonth() + 1, dia: reloj.getUTCDate() };
}

/**
 * El día de Chile de un instante como lo guarda una columna de fecha sin hora: medianoche UTC. Sirve
 * para comparar con un vencimiento (RN-02, RN-07).
 */
export function diaEnChileComoFecha(instante: Date): Date {
  const { anio, mes, dia } = diaEnChile(instante);
  return new Date(Date.UTC(anio, mes - 1, dia));
}

function mismoDia(a: Dia, b: Dia): boolean {
  return a.anio === b.anio && a.mes === b.mes && a.dia === b.dia;
}

/**
 * Instante en que empieza un día de Chile. Prueba la medianoche con el desfase de antes y con el de
 * después de un posible cambio de hora, y se queda con la primera que cae en ese día: si la
 * medianoche no existe, porque el reloj saltó de las 24:00 a la 01:00, esa es la hora del salto.
 */
export function inicioDelDiaEnChile(dia: Dia): Date {
  const medianoche = Date.UTC(dia.anio, dia.mes - 1, dia.dia);
  const candidatos = [medianoche, medianoche + UN_DIA]
    .map((referencia) => new Date(medianoche - desfaseDeChile(new Date(referencia))))
    .filter((candidato) => mismoDia(diaEnChile(candidato), dia))
    .map((candidato) => candidato.getTime());
  if (candidatos.length === 0) {
    throw new Error(`No se pudo calcular el inicio del día ${dia.anio}-${dia.mes}-${dia.dia}`);
  }
  return new Date(Math.min(...candidatos));
}

/** Inicio del día de Chile que contiene a `instante`. Es la franja de las tareas diarias. */
export function inicioDelDiaDe(instante: Date): Date {
  return inicioDelDiaEnChile(diaEnChile(instante));
}

/** El día siguiente del calendario. */
export function diaSiguiente(dia: Dia): Dia {
  const siguiente = new Date(Date.UTC(dia.anio, dia.mes - 1, dia.dia + 1));
  return {
    anio: siguiente.getUTCFullYear(),
    mes: siguiente.getUTCMonth() + 1,
    dia: siguiente.getUTCDate(),
  };
}

/** Lee un día escrito como «aaaa-mm-dd» (el valor de un campo de fecha). Null si no existe. */
export function leerDia(texto: string): Dia | null {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  if (!partes) return null;
  const [anio, mes, dia] = [Number(partes[1]), Number(partes[2]), Number(partes[3])];
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  if (fecha.getUTCFullYear() !== anio || fecha.getUTCMonth() !== mes - 1) return null;
  if (fecha.getUTCDate() !== dia || anio < 2000 || anio > 2100) return null;
  return { anio, mes, dia };
}

/**
 * Período de los filtros «Desde» y «Hasta» de un listado, con días escritos como «aaaa-mm-dd»: desde
 * el inicio de `desde` hasta el fin de `hasta`, en hora de Chile. Un día que no existe no filtra.
 */
export function periodoEnChile(desde?: string, hasta?: string): { gte?: Date; lt?: Date } {
  const inicio = desde ? leerDia(desde) : null;
  const fin = hasta ? leerDia(hasta) : null;
  return {
    ...(inicio ? { gte: inicioDelDiaEnChile(inicio) } : {}),
    ...(fin ? { lt: inicioDelDiaEnChile(diaSiguiente(fin)) } : {}),
  };
}

/**
 * Instante con la hora de un reloj de Chile escrita como si fuera UTC. Sirve para entregar fechas a
 * Excel, que no conoce zonas horarias: así la planilla muestra la hora de Chile.
 */
export function horaDeChileComoUtc(instante: Date): Date {
  return new Date(instante.getTime() + desfaseDeChile(instante));
}

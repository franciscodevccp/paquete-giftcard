import { type Dia, diaSiguiente } from '@/lib/fechas';
import { ZONA_HORARIA } from '@/lib/formato';
import type { Plazo } from '@/lib/niveles-de-servicio';

/**
 * Plazos hábiles de soporte (K.8, K.10 a K.13; RN-117 y RN-118; supuesto S-08). El horario de
 * atención va de lunes a viernes, de `soporte.horario_inicio` a `soporte.horario_fin` en hora de
 * Chile, sin los feriados de la tabla `Feriado`.
 *
 * - Un plazo en horas hábiles cuenta solo el tiempo dentro del horario.
 * - Un plazo en días hábiles vence a la misma hora, tantos días hábiles después.
 * - Si el plazo parte fuera del horario, empieza al abrir el siguiente día hábil.
 *
 * Las cuentas se hacen con el reloj de Chile: un día de cambio de hora no tiene 24 horas, pero Chile
 * cambia a medianoche, fuera del horario. Funciones puras: el horario y los feriados llegan como
 * datos, y la hora no sale del reloj del equipo.
 */

/** El horario de atención y los feriados con que se calculan los plazos. */
export type Calendario = {
  /** Hora de apertura y de cierre, «hh:mm» (`soporte.horario_inicio` y `soporte.horario_fin`). */
  inicio: string;
  fin: string;
  /** Días feriados, «aaaa-mm-dd». */
  feriados: ReadonlySet<string>;
};

const UNA_HORA = 60 * 60 * 1000;
const UN_MINUTO = 60 * 1000;

/** Hasta dónde busca un día hábil: un calendario sin ninguno es un error de configuración. */
const DIAS_MAXIMOS_SIN_ATENCION = 366;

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

/** Un momento según el reloj de Chile: su día y los milisegundos desde la medianoche del reloj. */
type Momento = { dia: Dia; ms: number };

function enChile(instante: Date): Momento {
  const partes: Record<string, number> = {};
  for (const parte of relojDeChile.formatToParts(instante)) {
    if (parte.type !== 'literal') partes[parte.type] = Number(parte.value);
  }
  const horas = partes.hour ?? 0;
  return {
    dia: { anio: partes.year ?? 0, mes: partes.month ?? 1, dia: partes.day ?? 1 },
    ms:
      (horas * 60 + (partes.minute ?? 0)) * UN_MINUTO +
      (partes.second ?? 0) * 1000 +
      instante.getUTCMilliseconds(),
  };
}

/**
 * El instante en que el reloj de Chile marca ese momento. Parte de la hora escrita como si fuera
 * UTC y la corrige con el desfase que mide el propio reloj, dos veces por si cruza un cambio de hora.
 */
function instanteDe({ dia, ms }: Momento): Date {
  const comoUtc = Date.UTC(dia.anio, dia.mes - 1, dia.dia) + ms;
  let instante = comoUtc + 4 * UNA_HORA;
  for (let vuelta = 0; vuelta < 2; vuelta += 1) {
    const reloj = enChile(new Date(instante));
    const marcado = Date.UTC(reloj.dia.anio, reloj.dia.mes - 1, reloj.dia.dia) + reloj.ms;
    instante += comoUtc - marcado;
  }
  return new Date(instante);
}

/** «aaaa-mm-dd» de un día, como se guardan los feriados. */
export function claveDelDia({ anio, mes, dia }: Dia): string {
  return `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/** Milisegundos desde la medianoche de una hora «hh:mm». */
function hora(texto: string): number {
  const partes = /^(\d{2}):(\d{2})$/.exec(texto);
  if (!partes) throw new Error(`Hora del horario de atención inválida: ${texto}`);
  return (Number(partes[1]) * 60 + Number(partes[2])) * UN_MINUTO;
}

/** Si el día es hábil: de lunes a viernes y no feriado. */
export function esDiaHabil(dia: Dia, feriados: ReadonlySet<string>): boolean {
  const diaDeLaSemana = new Date(Date.UTC(dia.anio, dia.mes - 1, dia.dia)).getUTCDay();
  return diaDeLaSemana >= 1 && diaDeLaSemana <= 5 && !feriados.has(claveDelDia(dia));
}

/** El siguiente día hábil después de `dia`. */
function siguienteDiaHabil(dia: Dia, feriados: ReadonlySet<string>): Dia {
  let siguiente = diaSiguiente(dia);
  for (let vuelta = 0; !esDiaHabil(siguiente, feriados); vuelta += 1) {
    if (vuelta > DIAS_MAXIMOS_SIN_ATENCION) {
      throw new Error('El calendario de atención no tiene días hábiles');
    }
    siguiente = diaSiguiente(siguiente);
  }
  return siguiente;
}

/** Apertura y cierre del horario, en milisegundos desde la medianoche, revisados. */
function horario(calendario: Calendario): { apertura: number; cierre: number } {
  const apertura = hora(calendario.inicio);
  const cierre = hora(calendario.fin);
  if (apertura >= cierre) {
    throw new Error(
      `El horario de atención no abre antes de cerrar: ${calendario.inicio} a ${calendario.fin}`,
    );
  }
  return { apertura, cierre };
}

/**
 * Desde cuándo corre un plazo que parte en `desde` (RN-118): ese mismo momento si cae dentro del
 * horario de un día hábil, o la apertura del siguiente momento de atención.
 */
function partida(desde: Date, calendario: Calendario): Momento {
  const { apertura, cierre } = horario(calendario);
  const { dia, ms } = enChile(desde);
  if (esDiaHabil(dia, calendario.feriados)) {
    if (ms < apertura) return { dia, ms: apertura };
    if (ms < cierre) return { dia, ms };
  }
  return { dia: siguienteDiaHabil(dia, calendario.feriados), ms: apertura };
}

/** El instante desde el que corre un plazo que parte en `desde` (RN-118). */
export function inicioDelPlazo(desde: Date, calendario: Calendario): Date {
  return instanteDe(partida(desde, calendario));
}

/** Vence después de `horas` horas dentro del horario de atención. */
export function sumarHorasHabiles(desde: Date, horas: number, calendario: Calendario): Date {
  const { cierre } = horario(calendario);
  let momento = partida(desde, calendario);
  let restante = horas * UNA_HORA;
  for (;;) {
    const disponible = cierre - momento.ms;
    if (restante <= disponible) return instanteDe({ dia: momento.dia, ms: momento.ms + restante });
    restante -= disponible;
    momento = {
      dia: siguienteDiaHabil(momento.dia, calendario.feriados),
      ms: hora(calendario.inicio),
    };
  }
}

/** Vence a la misma hora, `dias` días hábiles después de que empieza a correr. */
export function sumarDiasHabiles(desde: Date, dias: number, calendario: Calendario): Date {
  const inicio = partida(desde, calendario);
  let dia = inicio.dia;
  for (let contados = 0; contados < dias; contados += 1) {
    dia = siguienteDiaHabil(dia, calendario.feriados);
  }
  return instanteDe({ dia, ms: inicio.ms });
}

/** El vencimiento de un plazo de la tabla de niveles de servicio que parte en `desde`. */
export function vencimiento(desde: Date, plazo: Plazo, calendario: Calendario): Date {
  return plazo.unidad === 'HORAS_HABILES'
    ? sumarHorasHabiles(desde, plazo.cantidad, calendario)
    : sumarDiasHabiles(desde, plazo.cantidad, calendario);
}

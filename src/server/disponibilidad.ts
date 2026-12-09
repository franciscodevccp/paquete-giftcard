import { diaEnChile, inicioDelDiaEnChile } from '@/lib/fechas';

/**
 * Disponibilidad mensual (K.14, K.15; docs/05-reglas-de-negocio.md, sección 9). La mide el monitor
 * externo, que consulta `/api/salud` cada minuto con su token: cada minuto en que la plataforma le
 * respondió queda en `chequeo_monitor`. Con esos minutos y las mantenciones avisadas y autorizadas se
 * calcula la disponibilidad de un mes de Chile, o del mes en curso hasta ahora.
 *
 * - Un minuto sin respuesta cuenta como caída solo si el hueco entre dos respuestas pasa de
 *   `HUECO_TOLERADO_MINUTOS`: el monitor consulta cada minuto con algunos segundos de variación, y
 *   un minuto sin consulta registrada puede ser solo eso. Pasado ese hueco, la caída va desde el
 *   minuto siguiente a la última respuesta hasta la respuesta que vuelve, como la cuenta el monitor.
 * - El tiempo de las mantenciones avisadas y autorizadas no cuenta (bases: 99 %, «sin contar
 *   mantenciones avisadas y autorizadas»): sale del tiempo medido, y una caída dentro de una
 *   mantención no es caída.
 * - Se mide desde el inicio del período si el monitor respondió en los `ANTECEDENTE_MAXIMO_DIAS`
 *   anteriores; si no, desde su primera respuesta dentro del período. Sin respuestas en el período
 *   no hay medición: no se distingue un monitor detenido de una plataforma caída todo el mes.
 *
 * Funciones puras: los minutos y las mantenciones llegan como datos, y la hora no sale del reloj.
 */

/** Meta mensual de las bases (K.14): 99 % de disponibilidad. */
export const META_DE_DISPONIBILIDAD = 99;

/** Hueco entre dos respuestas que todavía no es caída, en minutos. */
export const HUECO_TOLERADO_MINUTOS = 2;

/** Cuánto antes del período se busca una respuesta del monitor para medir desde su inicio. */
export const ANTECEDENTE_MAXIMO_DIAS = 7;

const UN_MINUTO = 60_000;

export type Intervalo = { desde: Date; hasta: Date };

/** Un mes del calendario: año y mes (1 a 12). */
export type Mes = { anio: number; mes: number };

export type EntradaDeDisponibilidad = {
  /** El período: un mes de Chile, o desde su inicio hasta ahora. */
  periodo: Intervalo;
  /**
   * Minutos en que la plataforma respondió al monitor: los del período, los de los
   * `ANTECEDENTE_MAXIMO_DIAS` anteriores y el primero después del período, si existe.
   */
  minutos: readonly Date[];
  /** Mantenciones avisadas y autorizadas, sin las canceladas, hasta su fin real. */
  mantenciones: readonly Intervalo[];
};

export type Disponibilidad = {
  minutosDelPeriodo: number;
  /** Desde cuándo hay medición dentro del período, o null si el monitor no respondió en él. */
  medidoDesde: Date | null;
  minutosMedidos: number;
  minutosEnMantencion: number;
  minutosSinRespuesta: number;
  /**
   * Disponibilidad en centésimas de punto, truncada (9.973 es 99,73 %): así nunca se muestra 99,00 %
   * para un mes que no llegó al 99 %. Null sin medición, o si todo lo medido fue mantención.
   */
  centesimas: number | null;
  /** Si llegó a la meta, comparada sin redondear. Null cuando no hay porcentaje. */
  cumpleMeta: boolean | null;
  /** Lapsos sin respuesta fuera de las mantenciones, en orden. */
  caidas: Intervalo[];
};

function minutoDe(instante: Date): number {
  return Math.floor(instante.getTime() / UN_MINUTO) * UN_MINUTO;
}

function minutoSiguienteDe(instante: Date): number {
  return Math.ceil(instante.getTime() / UN_MINUTO) * UN_MINUTO;
}

type Tramo = { desde: number; hasta: number };

/** Recorta los tramos al período y une los que se tocan, en orden. */
function unir(tramos: readonly Tramo[], limite: Tramo): Tramo[] {
  const recortados = tramos
    .map((tramo) => ({
      desde: Math.max(tramo.desde, limite.desde),
      hasta: Math.min(tramo.hasta, limite.hasta),
    }))
    .filter((tramo) => tramo.desde < tramo.hasta)
    .sort((a, b) => a.desde - b.desde);
  const unidos: Tramo[] = [];
  for (const tramo of recortados) {
    const ultimo = unidos.at(-1);
    if (ultimo && tramo.desde <= ultimo.hasta) ultimo.hasta = Math.max(ultimo.hasta, tramo.hasta);
    else unidos.push({ ...tramo });
  }
  return unidos;
}

/** Lo que queda de los tramos al quitarles los de `quitar` (ambos unidos y en orden). */
function restar(tramos: readonly Tramo[], quitar: readonly Tramo[]): Tramo[] {
  const resultado: Tramo[] = [];
  for (const tramo of tramos) {
    let desde = tramo.desde;
    for (const hueco of quitar) {
      if (hueco.hasta <= desde || hueco.desde >= tramo.hasta) continue;
      if (hueco.desde > desde) resultado.push({ desde, hasta: hueco.desde });
      desde = Math.max(desde, hueco.hasta);
    }
    if (desde < tramo.hasta) resultado.push({ desde, hasta: tramo.hasta });
  }
  return resultado;
}

function minutosDe(tramos: readonly Tramo[]): number {
  return tramos.reduce((suma, tramo) => suma + (tramo.hasta - tramo.desde) / UN_MINUTO, 0);
}

/** La disponibilidad de un período (K.14). */
export function calcularDisponibilidad({
  periodo,
  minutos,
  mantenciones,
}: EntradaDeDisponibilidad): Disponibilidad {
  const desde = minutoDe(periodo.desde);
  const hasta = Math.max(desde, minutoDe(periodo.hasta));
  const minutosDelPeriodo = (hasta - desde) / UN_MINUTO;
  const respuestas = [...new Set(minutos.map(minutoDe))].sort((a, b) => a - b);

  const dentro = respuestas.filter((minuto) => minuto >= desde && minuto < hasta);
  const primeraDentro = dentro[0];
  if (primeraDentro === undefined) {
    return {
      minutosDelPeriodo,
      medidoDesde: null,
      minutosMedidos: 0,
      minutosEnMantencion: 0,
      minutosSinRespuesta: 0,
      centesimas: null,
      cumpleMeta: null,
      caidas: [],
    };
  }

  const antecedente = respuestas
    .filter(
      (minuto) => minuto < desde && desde - minuto <= ANTECEDENTE_MAXIMO_DIAS * 24 * 60 * UN_MINUTO,
    )
    .at(-1);
  const inicioMedido = antecedente === undefined ? primeraDentro : desde;
  const siguiente = respuestas.find((minuto) => minuto >= hasta);

  // Cada par de respuestas seguidas, y el fin del período como una respuesta más si no se conoce
  // la siguiente: un hueco mayor que el tolerado es caída desde el minuto que sigue a la primera.
  const marcas = [
    ...(antecedente === undefined ? [] : [antecedente]),
    ...dentro,
    siguiente ?? hasta,
  ];
  const huecos: Tramo[] = [];
  for (let indice = 1; indice < marcas.length; indice += 1) {
    const anterior = marcas[indice - 1] as number;
    const actual = marcas[indice] as number;
    if (actual - anterior > HUECO_TOLERADO_MINUTOS * UN_MINUTO) {
      huecos.push({ desde: anterior + UN_MINUTO, hasta: actual });
    }
  }

  const medido: Tramo = { desde: inicioMedido, hasta };
  const enMantencion = unir(
    mantenciones.map((mantencion) => ({
      desde: minutoDe(mantencion.desde),
      hasta: minutoSiguienteDe(mantencion.hasta),
    })),
    medido,
  );
  const caidas = restar(unir(huecos, medido), enMantencion);

  const minutosMedidos = (hasta - inicioMedido) / UN_MINUTO;
  const minutosEnMantencion = minutosDe(enMantencion);
  const minutosSinRespuesta = minutosDe(caidas);
  const base = minutosMedidos - minutosEnMantencion;
  const disponibles = base - minutosSinRespuesta;

  return {
    minutosDelPeriodo,
    medidoDesde: new Date(inicioMedido),
    minutosMedidos,
    minutosEnMantencion,
    minutosSinRespuesta,
    centesimas: base > 0 ? Math.floor((disponibles * 10_000) / base) : null,
    cumpleMeta: base > 0 ? disponibles * 100 >= META_DE_DISPONIBILIDAD * base : null,
    caidas: caidas.map((tramo) => ({ desde: new Date(tramo.desde), hasta: new Date(tramo.hasta) })),
  };
}

/** El mes de Chile al que pertenece un instante. */
export function mesDe(instante: Date): Mes {
  const { anio, mes } = diaEnChile(instante);
  return { anio, mes };
}

export function mesAnterior({ anio, mes }: Mes): Mes {
  return mes === 1 ? { anio: anio - 1, mes: 12 } : { anio, mes: mes - 1 };
}

export function mesSiguiente({ anio, mes }: Mes): Mes {
  return mes === 12 ? { anio: anio + 1, mes: 1 } : { anio, mes: mes + 1 };
}

/** Desde el inicio del mes en Chile hasta el inicio del siguiente. */
export function periodoDelMes(mes: Mes): Intervalo {
  const siguiente = mesSiguiente(mes);
  return {
    desde: inicioDelDiaEnChile({ ...mes, dia: 1 }),
    hasta: inicioDelDiaEnChile({ ...siguiente, dia: 1 }),
  };
}

/** El inicio, en Chile, del mes de un instante: la franja de la tarea mensual. */
export function inicioDelMesDe(instante: Date): Date {
  return periodoDelMes(mesDe(instante)).desde;
}

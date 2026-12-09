import { describe, expect, it } from 'vitest';

import {
  calcularDisponibilidad,
  mesAnterior,
  mesDe,
  periodoDelMes,
  type Intervalo,
} from '@/server/disponibilidad';

/** Un instante escrito en hora de Chile de verano (UTC−3), como «2026-12-09 10:00». */
function enChile(texto: string): Date {
  return new Date(`${texto.replace(' ', 'T')}:00-03:00`);
}

const UN_MINUTO = 60_000;

/** Un minuto con respuesta por cada minuto de `[desde, hasta)`, salvo los de `sin`. */
function respuestas(desde: Date, hasta: Date, sin: readonly Intervalo[] = []): Date[] {
  const minutos: Date[] = [];
  for (let instante = desde.getTime(); instante < hasta.getTime(); instante += UN_MINUTO) {
    if (sin.some(({ desde: de, hasta: a }) => instante >= de.getTime() && instante < a.getTime())) {
      continue;
    }
    minutos.push(new Date(instante));
  }
  return minutos;
}

const DICIEMBRE = periodoDelMes({ anio: 2026, mes: 12 });
/** Diciembre de 2026 completo, con una respuesta del monitor cada minuto desde el 30 de noviembre. */
const TODO_DICIEMBRE = respuestas(enChile('2026-11-30 00:00'), enChile('2027-01-01 00:05'));

describe('K.14 disponibilidad mensual', () => {
  it('K.14 un mes de Chile va de su primera medianoche a la del mes siguiente, también con cambio de hora', () => {
    expect(DICIEMBRE).toEqual({
      desde: enChile('2026-12-01 00:00'),
      hasta: enChile('2027-01-01 00:00'),
    });
    // Abril de 2027: el sábado 3 dura 25 horas, porque Chile vuelve a UTC−4 a medianoche.
    const abril = periodoDelMes({ anio: 2027, mes: 4 });
    expect(abril.desde).toEqual(enChile('2027-04-01 00:00'));
    expect(abril.hasta).toEqual(new Date('2027-05-01T00:00:00-04:00'));
    expect((abril.hasta.getTime() - abril.desde.getTime()) / UN_MINUTO).toBe(30 * 1440 + 60);
    expect(mesDe(enChile('2027-01-01 00:30'))).toEqual({ anio: 2027, mes: 1 });
    expect(mesDe(enChile('2026-12-31 23:59'))).toEqual({ anio: 2026, mes: 12 });
    expect(mesAnterior({ anio: 2027, mes: 1 })).toEqual({ anio: 2026, mes: 12 });
  });

  it('K.14 un mes con el monitor respondiendo cada minuto está 100 % disponible y cumple la meta', () => {
    expect(
      calcularDisponibilidad({ periodo: DICIEMBRE, minutos: TODO_DICIEMBRE, mantenciones: [] }),
    ).toEqual({
      minutosDelPeriodo: 31 * 1440,
      medidoDesde: DICIEMBRE.desde,
      minutosMedidos: 31 * 1440,
      minutosEnMantencion: 0,
      minutosSinRespuesta: 0,
      centesimas: 10_000,
      cumpleMeta: true,
      caidas: [],
    });
  });

  it('K.14 un hueco de dos minutos entre respuestas no es caída; uno mayor lo es desde el minuto que sigue a la última respuesta', () => {
    const conHuecos = respuestas(enChile('2026-11-30 00:00'), enChile('2027-01-01 00:05'), [
      // Sin respuesta registrada a las 10:00: el hueco entre 09:59 y 10:01 es de dos minutos.
      { desde: enChile('2026-12-09 10:00'), hasta: enChile('2026-12-09 10:01') },
      // Sin respuestas de 15:00 a 16:29: la plataforma vuelve a responder a las 16:30.
      { desde: enChile('2026-12-09 15:00'), hasta: enChile('2026-12-09 16:30') },
    ]);
    const resultado = calcularDisponibilidad({
      periodo: DICIEMBRE,
      minutos: conHuecos,
      mantenciones: [],
    });
    expect(resultado.caidas).toEqual([
      { desde: enChile('2026-12-09 15:00'), hasta: enChile('2026-12-09 16:30') },
    ]);
    expect(resultado.minutosSinRespuesta).toBe(90);
    // 44.550 de 44.640 minutos: 99,798 %, que se muestra truncado como 99,79 %.
    expect(resultado.centesimas).toBe(9979);
    expect(resultado.cumpleMeta).toBe(true);
  });

  it('K.14 el tiempo de una mantención avisada y autorizada no cuenta, y una caída dentro de ella no es caída', () => {
    const conCaida = respuestas(enChile('2026-11-30 00:00'), enChile('2027-01-01 00:05'), [
      { desde: enChile('2026-12-12 22:30'), hasta: enChile('2026-12-13 01:30') },
    ]);
    const resultado = calcularDisponibilidad({
      periodo: DICIEMBRE,
      minutos: conCaida,
      mantenciones: [
        // La mantención avisada va de 23:00 a 01:00: la caída de 22:30 a 23:00 y la de 01:00 a 01:30
        // sí cuentan.
        { desde: enChile('2026-12-12 23:00'), hasta: enChile('2026-12-13 01:00') },
      ],
    });
    expect(resultado.minutosEnMantencion).toBe(120);
    expect(resultado.caidas).toEqual([
      { desde: enChile('2026-12-12 22:30'), hasta: enChile('2026-12-12 23:00') },
      { desde: enChile('2026-12-13 01:00'), hasta: enChile('2026-12-13 01:30') },
    ]);
    expect(resultado.minutosSinRespuesta).toBe(60);
    // Se miden 44.640 minutos, de los que 120 son mantención: 44.460 disponibles de 44.520.
    expect(resultado.minutosMedidos).toBe(44_640);
    expect(resultado.centesimas).toBe(9986);
  });

  it('K.14 el fin real de una mantención que terminó antes y con segundos cuenta hasta el minuto siguiente', () => {
    const resultado = calcularDisponibilidad({
      periodo: DICIEMBRE,
      minutos: TODO_DICIEMBRE,
      mantenciones: [
        {
          desde: enChile('2026-12-12 23:00'),
          hasta: new Date(enChile('2026-12-12 23:40').getTime() + 12_000),
        },
      ],
    });
    expect(resultado.minutosEnMantencion).toBe(41);
  });

  it('K.14 sin respuestas del monitor en el período no hay medición, aunque haya respondido antes', () => {
    const noviembre = respuestas(enChile('2026-11-25 00:00'), enChile('2026-11-30 12:00'));
    expect(
      calcularDisponibilidad({ periodo: DICIEMBRE, minutos: noviembre, mantenciones: [] }),
    ).toEqual({
      minutosDelPeriodo: 44_640,
      medidoDesde: null,
      minutosMedidos: 0,
      minutosEnMantencion: 0,
      minutosSinRespuesta: 0,
      centesimas: null,
      cumpleMeta: null,
      caidas: [],
    });
  });

  it('K.14 si el monitor empezó a mitad de mes, se mide desde su primera respuesta', () => {
    const desdeEl10 = respuestas(enChile('2026-12-10 12:00'), enChile('2027-01-01 00:05'));
    const resultado = calcularDisponibilidad({
      periodo: DICIEMBRE,
      minutos: desdeEl10,
      mantenciones: [],
    });
    expect(resultado.medidoDesde).toEqual(enChile('2026-12-10 12:00'));
    expect(resultado.minutosMedidos).toBe(21 * 1440 + 12 * 60);
    expect(resultado.minutosSinRespuesta).toBe(0);
    expect(resultado.centesimas).toBe(10_000);
  });

  it('K.14 con respuestas en la semana anterior se mide desde el inicio del mes, y una caída que cruza el cambio de mes cuenta desde él', () => {
    const conCaida = respuestas(enChile('2026-11-30 00:00'), enChile('2027-01-01 00:05'), [
      { desde: enChile('2026-11-30 22:00'), hasta: enChile('2026-12-01 02:00') },
    ]);
    const resultado = calcularDisponibilidad({
      periodo: DICIEMBRE,
      minutos: conCaida,
      mantenciones: [],
    });
    expect(resultado.medidoDesde).toEqual(DICIEMBRE.desde);
    expect(resultado.caidas).toEqual([
      { desde: DICIEMBRE.desde, hasta: enChile('2026-12-01 02:00') },
    ]);
    expect(resultado.minutosSinRespuesta).toBe(120);
  });

  it('K.14 una caída al cerrar el mes cuenta hasta su fin, aunque la plataforma vuelva el mes siguiente', () => {
    const conCaida = respuestas(enChile('2026-11-30 00:00'), enChile('2027-01-01 03:00'), [
      { desde: enChile('2026-12-31 23:00'), hasta: enChile('2027-01-01 02:00') },
    ]);
    const resultado = calcularDisponibilidad({
      periodo: DICIEMBRE,
      minutos: conCaida,
      mantenciones: [],
    });
    expect(resultado.caidas).toEqual([
      { desde: enChile('2026-12-31 23:00'), hasta: DICIEMBRE.hasta },
    ]);
    expect(resultado.minutosSinRespuesta).toBe(60);
  });

  it('K.14 en el mes en curso se mide hasta ahora: la última respuesta de hace dos minutos no es caída, y la de hace cinco sí', () => {
    const ahora = enChile('2026-12-09 15:00');
    const enCurso = { desde: DICIEMBRE.desde, hasta: ahora };
    const hastaHaceDos = respuestas(enChile('2026-11-30 00:00'), enChile('2026-12-09 14:59'));
    expect(
      calcularDisponibilidad({ periodo: enCurso, minutos: hastaHaceDos, mantenciones: [] }),
    ).toMatchObject({ minutosMedidos: 8 * 1440 + 15 * 60, minutosSinRespuesta: 0 });

    const hastaHaceCinco = respuestas(enChile('2026-11-30 00:00'), enChile('2026-12-09 14:56'));
    expect(
      calcularDisponibilidad({ periodo: enCurso, minutos: hastaHaceCinco, mantenciones: [] }),
    ).toMatchObject({
      minutosSinRespuesta: 4,
      caidas: [{ desde: enChile('2026-12-09 14:56'), hasta: ahora }],
    });
  });

  it('K.14 el porcentaje se trunca y la meta se compara sin redondear: 98,996 % se muestra 98,99 % y no cumple', () => {
    // 25.000 minutos medidos, desde la primera respuesta, con 251 sin respuesta: 98,996 %.
    const inicio = enChile('2026-12-02 00:00');
    const fin = new Date(inicio.getTime() + 25_000 * UN_MINUTO);
    const periodo = { desde: DICIEMBRE.desde, hasta: fin };
    const conCaidaDe = (minutos: number) => [
      ...respuestas(inicio, fin, [
        {
          desde: enChile('2026-12-03 10:00'),
          hasta: new Date(enChile('2026-12-03 10:00').getTime() + minutos * UN_MINUTO),
        },
      ]),
      fin,
    ];
    const resultado = calcularDisponibilidad({
      periodo,
      minutos: conCaidaDe(251),
      mantenciones: [],
    });
    expect(resultado.minutosMedidos).toBe(25_000);
    expect(resultado.minutosSinRespuesta).toBe(251);
    expect(resultado.centesimas).toBe(9899);
    expect(resultado.cumpleMeta).toBe(false);

    // Con 250 minutos sin respuesta es justo el 99 %: cumple.
    const justo = calcularDisponibilidad({ periodo, minutos: conCaidaDe(250), mantenciones: [] });
    expect(justo.minutosSinRespuesta).toBe(250);
    expect(justo.centesimas).toBe(9900);
    expect(justo.cumpleMeta).toBe(true);
  });
});

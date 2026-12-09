import { describe, expect, it } from 'vitest';

import {
  type Calendario,
  esDiaHabil,
  inicioDelPlazo,
  sumarDiasHabiles,
  sumarHorasHabiles,
  vencimiento,
} from '@/server/dias-habiles';

/**
 * Plazos hábiles de soporte (K.8, K.10 a K.13; RN-117 y RN-118). Las fechas van en UTC, con su hora
 * de Chile al lado: de septiembre a abril Chile está a UTC−3, y de abril a septiembre a UTC−4.
 */

/** Feriados de Chile de diciembre de 2026 y de 2027 que usan los casos (docs/05, sección 9). */
const FERIADOS = new Set([
  '2026-12-08',
  '2026-12-25',
  '2027-01-01',
  '2027-09-17',
  '2027-09-18',
  '2027-09-19',
]);

const HORARIO: Calendario = { inicio: '09:00', fin: '18:00', feriados: FERIADOS };

/** Un instante escrito en hora de Chile con su desfase, por ejemplo `2026-12-11T17:00-03:00`. */
const en = (texto: string) => new Date(texto);

describe('K.8 RN-117 días hábiles', () => {
  it('K.8 RN-117 un día hábil es de lunes a viernes y no es feriado', () => {
    expect(esDiaHabil({ anio: 2026, mes: 12, dia: 9 }, FERIADOS)).toBe(true); // miércoles
    expect(esDiaHabil({ anio: 2026, mes: 12, dia: 12 }, FERIADOS)).toBe(false); // sábado
    expect(esDiaHabil({ anio: 2026, mes: 12, dia: 13 }, FERIADOS)).toBe(false); // domingo
    expect(esDiaHabil({ anio: 2026, mes: 12, dia: 8 }, FERIADOS)).toBe(false); // martes feriado
    expect(esDiaHabil({ anio: 2026, mes: 12, dia: 8 }, new Set())).toBe(true);
  });
});

describe('K.8 K.10 RN-118 plazos en horas hábiles', () => {
  it('K.10 RN-118 dentro del horario, cuatro horas hábiles vencen el mismo día', () => {
    expect(sumarHorasHabiles(en('2026-12-09T10:00-03:00'), 4, HORARIO)).toEqual(
      en('2026-12-09T14:00-03:00'),
    );
  });

  it('K.10 RN-118 un ticket crítico creado un viernes a las 17:00 vence el lunes a las 12:00 para responder y el miércoles a las 14:00 para solucionar', () => {
    const viernes = en('2026-12-11T17:00-03:00');
    expect(sumarHorasHabiles(viernes, 4, HORARIO)).toEqual(en('2026-12-14T12:00-03:00'));
    expect(sumarHorasHabiles(viernes, 24, HORARIO)).toEqual(en('2026-12-16T14:00-03:00'));
  });

  it('K.11 RN-118 ocho horas hábiles pasan al día siguiente y conservan los minutos', () => {
    expect(sumarHorasHabiles(en('2026-12-15T15:30-03:00'), 8, HORARIO)).toEqual(
      en('2026-12-16T14:30-03:00'),
    );
  });

  it('K.8 RN-118 un plazo que llega justo al cierre vence a las 18:00 de ese día', () => {
    expect(sumarHorasHabiles(en('2026-12-09T14:00-03:00'), 4, HORARIO)).toEqual(
      en('2026-12-09T18:00-03:00'),
    );
  });

  it('K.8 RN-118 un ticket creado el sábado empieza a correr el lunes a las 09:00', () => {
    const sabado = en('2026-12-12T11:00-03:00');
    expect(inicioDelPlazo(sabado, HORARIO)).toEqual(en('2026-12-14T09:00-03:00'));
    expect(sumarHorasHabiles(sabado, 4, HORARIO)).toEqual(en('2026-12-14T13:00-03:00'));
    expect(sumarHorasHabiles(en('2026-12-13T23:59-03:00'), 4, HORARIO)).toEqual(
      en('2026-12-14T13:00-03:00'),
    );
  });

  it('K.8 RN-118 antes de abrir empieza a las 09:00, y desde las 18:00 al día hábil siguiente', () => {
    expect(sumarHorasHabiles(en('2026-12-14T07:00-03:00'), 4, HORARIO)).toEqual(
      en('2026-12-14T13:00-03:00'),
    );
    expect(sumarHorasHabiles(en('2026-12-10T19:00-03:00'), 4, HORARIO)).toEqual(
      en('2026-12-11T13:00-03:00'),
    );
    expect(inicioDelPlazo(en('2026-12-10T18:00-03:00'), HORARIO)).toEqual(
      en('2026-12-11T09:00-03:00'),
    );
    expect(inicioDelPlazo(en('2026-12-10T17:59-03:00'), HORARIO)).toEqual(
      en('2026-12-10T17:59-03:00'),
    );
  });

  it('K.8 RN-117 un feriado no cuenta: de la víspera de Navidad pasa al lunes', () => {
    expect(sumarHorasHabiles(en('2026-12-24T16:00-03:00'), 4, HORARIO)).toEqual(
      en('2026-12-28T11:00-03:00'),
    );
  });

  it('K.8 RN-117 un ticket creado en un feriado empieza a correr el día hábil siguiente', () => {
    expect(sumarHorasHabiles(en('2026-12-08T10:00-03:00'), 4, HORARIO)).toEqual(
      en('2026-12-09T13:00-03:00'),
    );
  });

  it('K.8 RN-117 tres feriados seguidos de Fiestas Patrias y el fin de semana no cuentan', () => {
    expect(sumarHorasHabiles(en('2027-09-16T17:00-03:00'), 4, HORARIO)).toEqual(
      en('2027-09-20T12:00-03:00'),
    );
  });

  it('K.8 RN-118 cuenta con el reloj de Chile cuando cambia la hora en abril y en septiembre', () => {
    // El sábado 3 de abril de 2027 a las 24:00 Chile vuelve a UTC−4.
    expect(sumarHorasHabiles(en('2027-04-02T17:00-03:00'), 4, HORARIO)).toEqual(
      en('2027-04-05T12:00-04:00'),
    );
    // El sábado 4 de septiembre de 2027 a las 24:00 Chile pasa a UTC−3.
    expect(sumarHorasHabiles(en('2027-09-03T16:00-04:00'), 4, HORARIO)).toEqual(
      en('2027-09-06T11:00-03:00'),
    );
  });

  it('K.8 RN-117 usa el horario de los parámetros', () => {
    const otroHorario: Calendario = { inicio: '08:30', fin: '17:30', feriados: new Set() };
    expect(sumarHorasHabiles(en('2026-12-09T17:00-03:00'), 1, otroHorario)).toEqual(
      en('2026-12-10T09:00-03:00'),
    );
    expect(inicioDelPlazo(en('2026-12-09T08:45-03:00'), otroHorario)).toEqual(
      en('2026-12-09T08:45-03:00'),
    );
  });
});

describe('K.12 K.13 RN-118 plazos en días hábiles', () => {
  it('K.12 RN-118 un día hábil vence a la misma hora del día hábil siguiente', () => {
    expect(sumarDiasHabiles(en('2026-12-09T10:15-03:00'), 1, HORARIO)).toEqual(
      en('2026-12-10T10:15-03:00'),
    );
    expect(sumarDiasHabiles(en('2026-12-11T17:00-03:00'), 1, HORARIO)).toEqual(
      en('2026-12-14T17:00-03:00'),
    );
  });

  it('K.12 RN-117 cinco días hábiles saltan el feriado del 8 de diciembre y el fin de semana', () => {
    expect(sumarDiasHabiles(en('2026-12-07T10:00-03:00'), 5, HORARIO)).toEqual(
      en('2026-12-15T10:00-03:00'),
    );
  });

  it('K.13 RN-118 creado fuera del horario, el plazo en días parte a la apertura siguiente', () => {
    expect(sumarDiasHabiles(en('2026-12-12T11:00-03:00'), 2, HORARIO)).toEqual(
      en('2026-12-16T09:00-03:00'),
    );
    expect(sumarDiasHabiles(en('2026-12-09T20:00-03:00'), 1, HORARIO)).toEqual(
      en('2026-12-11T09:00-03:00'),
    );
  });

  it('K.13 RN-117 diez días hábiles cruzan Navidad y Año Nuevo', () => {
    expect(sumarDiasHabiles(en('2026-12-21T11:00-03:00'), 10, HORARIO)).toEqual(
      en('2027-01-06T11:00-03:00'),
    );
  });
});

describe('K.10 a K.13 vencimiento según la tabla de niveles', () => {
  it('K.10 K.11 K.12 K.13 calcula con la cantidad y la unidad de cada plazo', () => {
    const miercoles = en('2026-12-09T10:00-03:00');
    expect(vencimiento(miercoles, { cantidad: 4, unidad: 'HORAS_HABILES' }, HORARIO)).toEqual(
      en('2026-12-09T14:00-03:00'),
    );
    expect(vencimiento(miercoles, { cantidad: 3, unidad: 'DIAS_HABILES' }, HORARIO)).toEqual(
      en('2026-12-14T10:00-03:00'),
    );
  });

  it('K.8 un horario que no abre antes de cerrar es un error de configuración', () => {
    expect(() =>
      sumarHorasHabiles(en('2026-12-09T10:00-03:00'), 4, {
        inicio: '18:00',
        fin: '09:00',
        feriados: new Set(),
      }),
    ).toThrow('El horario de atención no abre antes de cerrar');
  });
});

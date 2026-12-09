import { describe, expect, test } from 'vitest';

import { fechaYHoraDeChileParaCampo, leerFechaYHoraDeChile } from '@/lib/fechas';
import {
  esquemaDeAviso,
  esquemaDeInforme,
  estadoDelAviso,
  finRealDelAviso,
  formatearDisponibilidad,
  formatearMinutos,
  mensajeDeJustificacion,
  nombreDelMes,
  quedaFueraDePlazo,
} from '@/lib/mantenciones';
import { inicioDelMesDe } from '@/server/disponibilidad';

/**
 * Avisos de mantención (T10.3: K.14 a K.17; RN-122 y RN-123): la lectura de la fecha y hora de
 * Chile que escribe el formulario, con los cambios de hora; los estados, que salen de las fechas;
 * las 48 horas de anticipación, el esquema del aviso y los formatos del informe.
 */

const UNA_HORA = 60 * 60 * 1000;

describe('K.16 fecha y hora de Chile', () => {
  test('K.16 lee la fecha y hora de Chile del formulario en verano y en invierno', () => {
    // Diciembre: Chile está 3 horas detrás de UTC; julio: 4 horas.
    expect(leerFechaYHoraDeChile('2026-12-12T22:00')).toEqual(new Date('2026-12-13T01:00:00Z'));
    expect(leerFechaYHoraDeChile('2026-07-10T22:00')).toEqual(new Date('2026-07-11T02:00:00Z'));
    expect(leerFechaYHoraDeChile('2026-12-31T23:59')).toEqual(new Date('2027-01-01T02:59:00Z'));
  });

  test('K.16 rechaza la hora que se salta en septiembre y toma la primera vez de la que se repite en abril', () => {
    // El 06-09-2026, a las 00:00, los relojes pasan a la 01:00: de 00:00 a 00:59 no existe.
    expect(leerFechaYHoraDeChile('2026-09-06T00:30')).toBeNull();
    expect(leerFechaYHoraDeChile('2026-09-06T01:00')).toEqual(new Date('2026-09-06T04:00:00Z'));
    expect(leerFechaYHoraDeChile('2026-09-05T23:59')).toEqual(new Date('2026-09-06T03:59:00Z'));
    // El 04-04-2026, de 23:00 a 23:59 ocurre dos veces: la primera, todavía en horario de verano.
    expect(leerFechaYHoraDeChile('2026-04-04T23:30')).toEqual(new Date('2026-04-05T02:30:00Z'));
  });

  test('K.16 rechaza una fecha u hora que no existe o con otro formato', () => {
    for (const texto of [
      '',
      '2026-02-30T10:00',
      '2026-12-12T24:00',
      '2026-12-12T10:60',
      '2026-12-12 10:00',
      '2026-12-12T10:00:00',
      '12-12-2026T10:00',
      '1999-12-31T10:00',
    ]) {
      expect(leerFechaYHoraDeChile(texto), texto).toBeNull();
    }
  });

  test('K.16 escribe un instante como lo muestra el campo de fecha y hora', () => {
    expect(fechaYHoraDeChileParaCampo(new Date('2026-12-13T01:00:00Z'))).toBe('2026-12-12T22:00');
    expect(fechaYHoraDeChileParaCampo(new Date('2026-07-11T02:00:59Z'))).toBe('2026-07-10T22:00');
    const instante = new Date('2026-04-05T03:30:00Z');
    expect(leerFechaYHoraDeChile(fechaYHoraDeChileParaCampo(instante))).toEqual(
      new Date(instante.getTime() - UNA_HORA),
    );
  });
});

describe('K.16 RN-122 estados y anticipación', () => {
  const aviso = {
    inicio: new Date('2026-12-13T01:00:00Z'),
    fin: new Date('2026-12-13T03:00:00Z'),
    finalizadaEn: null,
    canceladoEn: null,
  };

  test('K.16 el estado del aviso sale de sus fechas', () => {
    expect(estadoDelAviso(aviso, new Date('2026-12-13T00:59:59Z'))).toBe('PROGRAMADO');
    expect(estadoDelAviso(aviso, aviso.inicio)).toBe('EN_CURSO');
    expect(estadoDelAviso(aviso, new Date('2026-12-13T02:59:59Z'))).toBe('EN_CURSO');
    expect(estadoDelAviso(aviso, aviso.fin)).toBe('FINALIZADO');

    const finalizada = { ...aviso, finalizadaEn: new Date('2026-12-13T02:00:00Z') };
    expect(estadoDelAviso(finalizada, new Date('2026-12-13T02:30:00Z'))).toBe('FINALIZADO');
    expect(finRealDelAviso(finalizada)).toEqual(finalizada.finalizadaEn);
    expect(finRealDelAviso(aviso)).toEqual(aviso.fin);

    const cancelada = { ...aviso, canceladoEn: new Date('2026-12-12T12:00:00Z') };
    expect(estadoDelAviso(cancelada, new Date('2026-12-13T02:00:00Z'))).toBe('CANCELADO');
  });

  test('RN-122 un aviso con menos de 48 horas de anticipación queda fuera de plazo', () => {
    const publicado = new Date('2026-12-09T13:00:00Z');
    expect(quedaFueraDePlazo(new Date(publicado.getTime() + 48 * UNA_HORA), publicado)).toBe(false);
    expect(
      quedaFueraDePlazo(new Date(publicado.getTime() + 48 * UNA_HORA - 60_000), publicado),
    ).toBe(true);
    expect(quedaFueraDePlazo(new Date(publicado.getTime() + UNA_HORA), publicado)).toBe(true);
  });

  test('K.16 K.17 la justificación dice por qué se pide', () => {
    expect(mensajeDeJustificacion(true, false)).toContain('menos de 48 horas');
    expect(mensajeDeJustificacion(false, true)).toContain('horario laboral');
    expect(mensajeDeJustificacion(true, true)).toMatch(/48 horas.*horario laboral/);
  });
});

describe('K.16 esquema del aviso', () => {
  const valido = {
    titulo: 'Actualización de la plataforma',
    mensaje: 'La plataforma no estará disponible durante la actualización.',
    inicio: '2026-12-12T22:00',
    fin: '2026-12-13T00:00',
  };

  test('K.16 acepta un aviso completo y deja vacíos los textos opcionales en blanco', () => {
    const leido = esquemaDeAviso.parse({ ...valido, autorizadaPor: '  ', justificacion: '' });
    expect(leido).toEqual({ ...valido, autorizadaPor: undefined, justificacion: undefined });
  });

  test('K.16 rechaza un fin que no es posterior al inicio y textos fuera de su largo', () => {
    const errores = (entrada: Record<string, unknown>) => {
      const resultado = esquemaDeAviso.safeParse(entrada);
      if (resultado.success) throw new Error('Se esperaba un error.');
      return Object.fromEntries(
        resultado.error.issues.map((problema) => [problema.path.join('.'), problema.message]),
      );
    };
    expect(errores({ ...valido, fin: valido.inicio })).toEqual({
      fin: 'El fin debe ser posterior al inicio.',
    });
    expect(errores({ ...valido, titulo: 'Act' })).toEqual({
      titulo: 'El título debe tener al menos 5 caracteres.',
    });
    expect(errores({ ...valido, justificacion: 'Corta' })).toEqual({
      justificacion: 'La justificación debe tener al menos 10 caracteres.',
    });
    expect(errores({ ...valido, inicio: '12-12-2026 22:00' })).toEqual({
      inicio: 'Indique el inicio con fecha y hora.',
    });
  });

  test('K.15 el mes de un informe se escribe con año y mes', () => {
    expect(esquemaDeInforme.parse({ mes: ' 2026-11 ' })).toEqual({ mes: '2026-11' });
    expect(esquemaDeInforme.safeParse({ mes: '2026-13' }).success).toBe(false);
    expect(esquemaDeInforme.safeParse({ mes: '11-2026' }).success).toBe(false);
  });
});

describe('K.15 formatos del informe', () => {
  test('K.15 muestra la disponibilidad truncada con dos decimales, los minutos y el mes', () => {
    expect(formatearDisponibilidad(9973)).toBe('99,73 %');
    expect(formatearDisponibilidad(10_000)).toBe('100,00 %');
    expect(formatearDisponibilidad(5)).toBe('0,05 %');
    expect(formatearDisponibilidad(null)).toBe('Sin medición');
    expect(formatearMinutos(0)).toBe('0 min');
    expect(formatearMinutos(45)).toBe('45 min');
    expect(formatearMinutos(60)).toBe('1 h');
    expect(formatearMinutos(90)).toBe('1 h 30 min');
    expect(nombreDelMes({ anio: 2026, mes: 11 })).toBe('Noviembre de 2026');
    expect(nombreDelMes({ anio: 2027, mes: 1 })).toBe('Enero de 2027');
  });

  test('K.15 la tarea mensual toma como franja el inicio del mes de Chile', () => {
    // El 01-12-2026 a las 00:30 de Chile es el 01-12 a las 03:30 UTC.
    expect(inicioDelMesDe(new Date('2026-12-01T03:30:00Z'))).toEqual(
      new Date('2026-12-01T03:00:00Z'),
    );
    // El 30-11 a las 23:00 de Chile todavía es noviembre, aunque en UTC ya sea diciembre.
    expect(inicioDelMesDe(new Date('2026-12-01T02:00:00Z'))).toEqual(
      new Date('2026-11-01T03:00:00Z'),
    );
    // Julio: Chile está 4 horas detrás de UTC.
    expect(inicioDelMesDe(new Date('2026-07-15T12:00:00Z'))).toEqual(
      new Date('2026-07-01T04:00:00Z'),
    );
  });
});

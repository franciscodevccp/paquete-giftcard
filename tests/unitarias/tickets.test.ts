import { describe, expect, test } from 'vitest';

import {
  accionesPosibles,
  admite,
  esquemaDeRespuesta,
  esquemaDeTicket,
  NIVELES,
  NIVELES_DE_TICKET,
  nombreDelNivel,
  rutasQueContienen,
} from '@/lib/tickets';
import { correoDeCambioDeTicket } from '@/server/correo/plantillas-de-soporte';

/**
 * Reglas de la plataforma de tickets que no necesitan la base (T10.1: K.2, K.4 a K.7, K.9): los
 * niveles, qué acción admite cada estado y quién la hace, el alcance de soporte por unidad, y el
 * correo de cada cambio.
 */

const CATEGORIA = '0193b3c4-1d2e-7f00-8a00-000000000001';

describe('K.9 niveles del incidente', () => {
  test('K.9 RN-115 los cuatro niveles tienen nombre, color y una definición visible al registrar', () => {
    expect(NIVELES_DE_TICKET).toEqual(['CRITICO', 'ALTO', 'MEDIO', 'BAJO']);
    expect(NIVELES_DE_TICKET.map((nivel) => [NIVELES[nivel].nombre, NIVELES[nivel].tono])).toEqual([
      ['Crítico', 'peligro'],
      ['Alto', 'advertencia'],
      ['Medio', 'informacion'],
      ['Bajo', 'neutro'],
    ]);
    for (const nivel of NIVELES_DE_TICKET) {
      expect(NIVELES[nivel].definicion.length).toBeGreaterThan(20);
    }
    expect(nombreDelNivel('CRITICO')).toBe('Crítico');
    // Un código desconocido se muestra tal cual, sin romper la pantalla.
    expect(nombreDelNivel('OTRO')).toBe('OTRO');
  });

  test('K.4 K.9 el registro exige título, descripción, nivel y categoría, y quita los espacios de los extremos', () => {
    expect(
      esquemaDeTicket.parse({
        titulo: '  No puedo ingresar  ',
        descripcion: '  La página queda en blanco al ingresar.  ',
        nivel: 'MEDIO',
        categoriaId: CATEGORIA,
      }),
    ).toEqual({
      titulo: 'No puedo ingresar',
      descripcion: 'La página queda en blanco al ingresar.',
      nivel: 'MEDIO',
      categoriaId: CATEGORIA,
    });
    const errores = esquemaDeTicket.safeParse({
      titulo: 'Hola',
      descripcion: 'Corta',
      nivel: 'URGENTE',
      categoriaId: 'una',
    }).error?.issues;
    expect(errores?.map(({ path, message }) => [path.join('.'), message])).toEqual([
      ['titulo', 'El título debe tener al menos 5 caracteres.'],
      ['descripcion', 'Describa el problema en al menos 10 caracteres.'],
      ['nivel', 'Elija el nivel del incidente.'],
      ['categoriaId', 'Elija la categoría.'],
    ]);
  });

  test('K.5 RN-120 al responder, soporte deja el ticket «En atención» o «En espera del usuario», y nada más', () => {
    const respuesta = { ticketId: CATEGORIA, contenido: 'Lo revisamos.' };
    expect(
      esquemaDeRespuesta.safeParse({ ...respuesta, estado: 'EN_ESPERA_USUARIO' }).success,
    ).toBe(true);
    expect(esquemaDeRespuesta.safeParse({ ...respuesta, estado: 'RESUELTO' }).success).toBe(false);
    expect(esquemaDeRespuesta.safeParse({ ...respuesta, estado: 'CERRADO' }).success).toBe(false);
  });
});

describe('K.5 K.7 acciones según el estado y quién mira el ticket', () => {
  test('K.7 RN-120 un ticket en curso admite comentarios y cambios; uno resuelto solo se reabre o se cierra; uno cerrado ya no cambia', () => {
    for (const estado of ['ABIERTO', 'EN_ATENCION', 'EN_ESPERA_USUARIO']) {
      expect(admite('COMENTAR', estado)).toBe(true);
      expect(admite('RESOLVER', estado)).toBe(true);
      expect(admite('REABRIR', estado)).toBe(false);
      expect(admite('CERRAR', estado)).toBe(false);
    }
    expect(admite('REABRIR', 'RESUELTO')).toBe(true);
    expect(admite('CERRAR', 'RESUELTO')).toBe(true);
    expect(admite('COMENTAR', 'RESUELTO')).toBe(false);
    for (const accion of [
      'COMENTAR',
      'REABRIR',
      'ASIGNAR',
      'RESPONDER',
      'RECLASIFICAR',
      'RESOLVER',
      'CERRAR',
    ] as const) {
      expect(admite(accion, 'CERRADO')).toBe(false);
    }
  });

  test('K.5 K.6 quien registró el ticket lo comenta y lo reabre; soporte lo asigna, lo responde, lo reclasifica, lo resuelve y lo cierra', () => {
    const quienLoRegistro = { esQuienLoRegistro: true, gestiona: false };
    const soporte = { esQuienLoRegistro: false, gestiona: true };
    const soloMira = { esQuienLoRegistro: false, gestiona: false };
    expect(accionesPosibles('ABIERTO', quienLoRegistro)).toEqual(['COMENTAR']);
    expect(accionesPosibles('RESUELTO', quienLoRegistro)).toEqual(['REABRIR']);
    expect(accionesPosibles('EN_ESPERA_USUARIO', soporte)).toEqual([
      'ASIGNAR',
      'RESPONDER',
      'RECLASIFICAR',
      'RESOLVER',
    ]);
    expect(accionesPosibles('RESUELTO', soporte)).toEqual(['CERRAR']);
    expect(accionesPosibles('ABIERTO', soloMira)).toEqual([]);
    // Soporte que registró su propio ticket tiene las dos clases de acciones.
    expect(accionesPosibles('RESUELTO', { esQuienLoRegistro: true, gestiona: true })).toEqual([
      'REABRIR',
      'CERRAR',
    ]);
    expect(accionesPosibles('CERRADO', { esQuienLoRegistro: true, gestiona: true })).toEqual([]);
  });

  test('K.6 el alcance de soporte sobre una unidad sale de su ruta y de las de sus superiores', () => {
    expect(rutasQueContienen('/nac/r08/rf-041/')).toEqual([
      '/nac/',
      '/nac/r08/',
      '/nac/r08/rf-041/',
    ]);
    expect(rutasQueContienen('/nac/')).toEqual(['/nac/']);
  });
});

describe('K.2 correo de cada cambio', () => {
  test('K.2 el correo nombra el ticket, el cambio, su estado, su nivel y su responsable, con el enlace y la casilla de la mesa de ayuda', () => {
    const mensaje = correoDeCambioDeTicket({
      para: 'ana@ejemplo.cl',
      nombre: 'Ana Rivas',
      folio: 'TKT-2026-000001',
      titulo: 'No puedo descargar el comprobante',
      cambio: 'Soporte respondió el ticket.',
      estado: 'En espera del usuario',
      nivel: 'Alto',
      responsable: null,
      enlace: 'https://plataforma.ejemplo.cl/soporte/abc',
      correoDeSoporte: 'soporte@ejemplo.cl',
      plataforma: 'Plataforma de prueba',
    });
    expect(mensaje.para).toBe('ana@ejemplo.cl');
    expect(mensaje.asunto).toBe('Ticket TKT-2026-000001: No puedo descargar el comprobante');
    expect(mensaje.texto.split('\n')).toEqual([
      'Hola, Ana Rivas:',
      '',
      'Soporte respondió el ticket.',
      '',
      'Ticket: TKT-2026-000001 · No puedo descargar el comprobante',
      'Estado: En espera del usuario',
      'Nivel: Alto',
      'Responsable: Sin asignar',
      '',
      'Vea el detalle y el historial de atención en:',
      'https://plataforma.ejemplo.cl/soporte/abc',
      '',
      'Este es un aviso automático de la Plataforma de prueba. Para continuar la atención, ingrese a la plataforma o escriba a la mesa de ayuda, soporte@ejemplo.cl.',
    ]);
  });
});

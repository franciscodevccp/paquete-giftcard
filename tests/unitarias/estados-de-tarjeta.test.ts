import { describe, expect, test } from 'vitest';

import { TipoMovimientoTarjeta } from '@/generated/prisma/enums';
import {
  buscarTransicion,
  esquemaDeAnulacion,
  esquemaDeBloqueo,
  esquemaDeCambioDeSubestado,
  esquemaDeDesbloqueo,
  ESTADOS_FINALES,
  TIPOS_DE_MOVIMIENTO,
  type ReglaDeTransicion,
} from '@/lib/estados-de-tarjeta';
import { ESTADOS_DE_TARJETA, TRANSICIONES_DE_TARJETA } from '@/server/configuracion/estados';

/**
 * Máquina de estados de la tarjeta sin base de datos (T2.2: C.8, L.4; docs/05-reglas-de-negocio.md,
 * sección 1.2): cada transición de la tabla se permite a quien le corresponde, y las demás se
 * rechazan.
 */

/** La tabla como la guarda `TransicionConfig` al iniciar: todas habilitadas. */
const REGLAS: ReglaDeTransicion[] = TRANSICIONES_DE_TARJETA.map((transicion) => ({
  regla: transicion.regla,
  desde: transicion.desde,
  hacia: transicion.hacia,
  accion: transicion.accion,
  permisoClave: transicion.permisoClave,
  automatica: transicion.automatica === true,
  activa: true,
}));

const TARJETA = '0190f5a0-0000-7000-8000-000000000001';
const MOTIVO = '0190f5a0-0000-7000-8000-000000000002';
const SUBESTADO = '0190f5a0-0000-7000-8000-000000000003';

describe('C.8 transiciones permitidas', () => {
  test('C.8 la tabla tiene las 23 transiciones de docs/05', () => {
    expect(REGLAS).toHaveLength(23);
  });

  test.each(REGLAS.map((regla) => [`${regla.regla} ${regla.desde} → ${regla.hacia}`, regla]))(
    'C.8 permite %s a quien le corresponde',
    (_nombre, regla) => {
      const origen = regla.automatica ? 'PLATAFORMA' : 'PERSONA';
      const resultado = buscarTransicion(REGLAS, regla.desde, regla.hacia, origen);
      expect(resultado).toEqual({ permitida: true, transicion: regla });
    },
  );

  test('C.8 las manuales que construye T2.2 exigen tarjetas.cambiar_estado: bloquear, desbloquear y anular', () => {
    const deT22 = REGLAS.filter((regla) =>
      ['RN-03', 'RN-04', 'RN-05', 'RN-06'].includes(regla.regla),
    );
    expect(deT22.map(({ desde, hacia }) => `${desde}>${hacia}`).sort()).toEqual([
      'ASIGNADA>BLOQUEADA',
      'BLOQUEADA>ANULADA',
      'BLOQUEADA>ASIGNADA',
      'BLOQUEADA>DISPONIBLE',
      'DISPONIBLE>ANULADA',
      'DISPONIBLE>BLOQUEADA',
    ]);
    for (const regla of deT22) expect(regla.permisoClave).toBe('tarjetas.cambiar_estado');
  });
});

describe('C.8 transiciones rechazadas', () => {
  test('C.8 RN-13 desde Anulada o Cerrada no sale ninguna transición, ni manual ni automática', () => {
    expect(ESTADOS_FINALES).toEqual(['ANULADA', 'CERRADA']);
    for (const desde of ESTADOS_FINALES) {
      for (const hacia of ESTADOS_DE_TARJETA) {
        for (const origen of ['PERSONA', 'PLATAFORMA'] as const) {
          expect(buscarTransicion(REGLAS, desde, hacia, origen), `${desde}>${hacia}`).toEqual({
            permitida: false,
            rechazo: 'ESTADO_FINAL',
          });
        }
      }
    }
  });

  test('C.8 rechaza pasar al mismo estado', () => {
    for (const estado of ESTADOS_DE_TARJETA.filter((codigo) => !ESTADOS_FINALES.includes(codigo))) {
      expect(buscarTransicion(REGLAS, estado, estado, 'PERSONA')).toEqual({
        permitida: false,
        rechazo: 'MISMO_ESTADO',
      });
    }
  });

  test.each([
    [
      'anular una tarjeta Asignada (RN-03 y RN-06 solo desde Disponible o Bloqueada)',
      'ASIGNADA',
      'ANULADA',
    ],
    ['bloquear una tarjeta Vencida', 'VENCIDA', 'BLOQUEADA'],
    ['bloquear una tarjeta Rendida', 'RENDIDA', 'BLOQUEADA'],
    ['devolver a Disponible una tarjeta Vencida', 'VENCIDA', 'DISPONIBLE'],
    ['anular una tarjeta Vencida', 'VENCIDA', 'ANULADA'],
    ['devolver a Disponible una tarjeta Reintegrada', 'REINTEGRADA', 'DISPONIBLE'],
    ['devolver a Disponible una tarjeta Reemitida', 'REEMITIDA', 'DISPONIBLE'],
    ['cerrar una tarjeta Disponible', 'DISPONIBLE', 'CERRADA'],
    ['pasar a Rendida una tarjeta Disponible', 'DISPONIBLE', 'RENDIDA'],
  ])('C.8 rechaza %s', (_nombre, desde, hacia) => {
    expect(buscarTransicion(REGLAS, desde, hacia, 'PERSONA')).toEqual({
      permitida: false,
      rechazo: 'SIN_TRANSICION',
    });
  });

  test('C.8 rechaza todo par de estados que no está en la tabla', () => {
    const enLaTabla = new Set(REGLAS.map(({ desde, hacia }) => `${desde}>${hacia}`));
    let rechazados = 0;
    for (const desde of ESTADOS_DE_TARJETA.filter((codigo) => !ESTADOS_FINALES.includes(codigo))) {
      for (const hacia of ESTADOS_DE_TARJETA) {
        if (desde === hacia || enLaTabla.has(`${desde}>${hacia}`)) continue;
        for (const origen of ['PERSONA', 'PLATAFORMA'] as const) {
          expect(buscarTransicion(REGLAS, desde, hacia, origen), `${desde}>${hacia}`).toEqual({
            permitida: false,
            rechazo: 'SIN_TRANSICION',
          });
        }
        rechazados += 1;
      }
    }
    // 7 estados no finales, cada uno hacia los otros 8, menos las 23 de la tabla.
    expect(rechazados).toBe(7 * 8 - 23);
  });

  test('C.8 una persona no hace una transición automática, y la plataforma no hace una manual', () => {
    expect(buscarTransicion(REGLAS, 'DISPONIBLE', 'VENCIDA', 'PERSONA')).toEqual({
      permitida: false,
      rechazo: 'OTRO_ORIGEN',
    });
    expect(buscarTransicion(REGLAS, 'ASIGNADA', 'RENDIDA', 'PERSONA')).toEqual({
      permitida: false,
      rechazo: 'OTRO_ORIGEN',
    });
    expect(buscarTransicion(REGLAS, 'DISPONIBLE', 'BLOQUEADA', 'PLATAFORMA')).toEqual({
      permitida: false,
      rechazo: 'OTRO_ORIGEN',
    });
  });

  test('L.4 una transición manual que la administración deshabilitó se rechaza; una automática sigue rigiendo', () => {
    const deshabilitadas = REGLAS.map((regla) => ({ ...regla, activa: false }));
    expect(buscarTransicion(deshabilitadas, 'DISPONIBLE', 'BLOQUEADA', 'PERSONA')).toEqual({
      permitida: false,
      rechazo: 'DESHABILITADA',
    });
    expect(buscarTransicion(deshabilitadas, 'DISPONIBLE', 'VENCIDA', 'PLATAFORMA')).toMatchObject({
      permitida: true,
    });
  });
});

describe('C.8 L.4 datos de cada acción', () => {
  test('C.8 bloquear y anular exigen el motivo de su catálogo, con detalle opcional de hasta 500 caracteres', () => {
    const base = { tarjetaId: TARJETA, version: 0, detalle: '', subestadoId: '' };
    expect(esquemaDeBloqueo.safeParse({ ...base, motivoId: '' }).error?.issues[0]?.message).toBe(
      'Elija el motivo del bloqueo.',
    );
    expect(esquemaDeAnulacion.safeParse({ ...base, motivoId: '' }).error?.issues[0]?.message).toBe(
      'Elija el motivo de la anulación.',
    );
    expect(esquemaDeBloqueo.parse({ ...base, motivoId: MOTIVO, detalle: '  Robo  ' })).toEqual({
      ...base,
      motivoId: MOTIVO,
      detalle: 'Robo',
    });
    expect(
      esquemaDeBloqueo.safeParse({ ...base, motivoId: MOTIVO, detalle: 'x'.repeat(501) }).success,
    ).toBe(false);
  });

  test('C.8 desbloquear y cambiar el subestado exigen un motivo escrito de 10 a 500 caracteres', () => {
    const base = { tarjetaId: TARJETA, version: 1, subestadoId: '' };
    for (const esquema of [esquemaDeDesbloqueo, esquemaDeCambioDeSubestado]) {
      expect(esquema.safeParse({ ...base, detalle: '' }).success).toBe(false);
      expect(esquema.safeParse({ ...base, detalle: 'Corto' }).success).toBe(false);
      expect(esquema.safeParse({ ...base, detalle: 'x'.repeat(501) }).success).toBe(false);
      expect(esquema.parse({ ...base, detalle: ' Se encontró la tarjeta. ' }).detalle).toBe(
        'Se encontró la tarjeta.',
      );
    }
  });

  test('L.4 el subestado es opcional: vacío o un valor de la lista', () => {
    const base = { tarjetaId: TARJETA, version: 0, motivoId: MOTIVO, detalle: '' };
    expect(esquemaDeBloqueo.safeParse({ ...base, subestadoId: '' }).success).toBe(true);
    expect(esquemaDeBloqueo.safeParse({ ...base, subestadoId: SUBESTADO }).success).toBe(true);
    expect(
      esquemaDeBloqueo.safeParse({ ...base, subestadoId: 'extraviada' }).error?.issues[0]?.message,
    ).toBe('Elija el subestado de la lista.');
  });

  test('C.8 la tarjeta y su versión son obligatorias en toda acción', () => {
    const sinTarjeta = { version: 0, motivoId: MOTIVO, detalle: '', subestadoId: '' };
    expect(esquemaDeBloqueo.safeParse(sinTarjeta).success).toBe(false);
    expect(
      esquemaDeBloqueo.safeParse({ ...sinTarjeta, tarjetaId: TARJETA, version: -1 }).success,
    ).toBe(false);
  });

  test('C.9 cada tipo de movimiento tiene su nombre visible', () => {
    expect(Object.keys(TIPOS_DE_MOVIMIENTO).sort()).toEqual(
      Object.values(TipoMovimientoTarjeta).sort(),
    );
  });
});

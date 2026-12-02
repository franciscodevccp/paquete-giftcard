import { describe, expect, test } from 'vitest';

import {
  describirNavegador,
  esquemaDeCambioConMotivo,
  esquemaDeEdicionDeUsuario,
  esquemaDeUsuarioNuevo,
  estaBloqueado,
} from '@/lib/usuarios';

const AHORA = new Date('2026-12-02T13:00:00.000Z');
const ID = '0193a5b2-7c1d-7e3f-8a4b-5c6d7e8f9a0b';

describe('B.1 B.8 esquemas de usuarios', () => {
  test('B.1 el usuario nuevo guarda el correo en minúsculas y sin espacios, y el nombre sin espacios sobrantes', () => {
    const resultado = esquemaDeUsuarioNuevo.parse({
      nombre: '  Camila Rojas Díaz ',
      correo: ' Camila.Rojas@Ejemplo.CL ',
      cargo: '  ',
      unidadPrincipalId: ID,
      clave: 'temporal-de-prueba-12',
    });

    expect(resultado).toEqual({
      nombre: 'Camila Rojas Díaz',
      correo: 'camila.rojas@ejemplo.cl',
      cargo: '',
      unidadPrincipalId: ID,
      clave: 'temporal-de-prueba-12',
    });
  });

  test('B.1 rechaza un nombre corto, un correo inválido, un cargo largo y la falta de unidad o de contraseña', () => {
    const resultado = esquemaDeUsuarioNuevo.safeParse({
      nombre: 'Al',
      correo: 'correo-sin-arroba',
      cargo: 'x'.repeat(101),
      unidadPrincipalId: '',
      clave: '',
    });

    expect(resultado.success).toBe(false);
    expect(resultado.error?.issues.map((problema) => [problema.path[0], problema.message])).toEqual(
      [
        ['nombre', 'Ingrese un nombre de al menos 3 caracteres.'],
        ['correo', 'Ingrese un correo válido.'],
        ['cargo', 'El cargo puede tener hasta 100 caracteres.'],
        ['unidadPrincipalId', 'Elija la unidad principal.'],
        ['clave', 'Ingrese la contraseña temporal.'],
      ],
    );
  });

  test('B.1 la edición exige el identificador y la versión del usuario', () => {
    const edicion = {
      nombre: 'Camila Rojas Díaz',
      correo: 'camila.rojas@ejemplo.cl',
      cargo: '',
      unidadPrincipalId: ID,
    };

    expect(esquemaDeEdicionDeUsuario.safeParse({ ...edicion, id: ID, version: 2 }).success).toBe(
      true,
    );
    expect(esquemaDeEdicionDeUsuario.safeParse(edicion).success).toBe(false);
    expect(esquemaDeEdicionDeUsuario.safeParse({ ...edicion, id: ID, version: -1 }).success).toBe(
      false,
    );
  });

  test('B.8 bloquear y desactivar piden un motivo de al menos 10 caracteres', () => {
    const motivo = (texto: string) =>
      esquemaDeCambioConMotivo.safeParse({ id: ID, version: 0, motivo: texto });

    expect(motivo('   ').error?.issues[0]?.message).toBe('Indique el motivo.');
    expect(motivo('Corto').error?.issues[0]?.message).toBe(
      'El motivo debe tener al menos 10 caracteres.',
    );
    expect(motivo('  Dejó de trabajar en la residencia. ').data?.motivo).toBe(
      'Dejó de trabajar en la residencia.',
    );
  });
});

describe('B.8 bloqueo vigente', () => {
  test('B.8 está bloqueado a mano o por intentos fallidos mientras dure el bloqueo temporal', () => {
    const enUnMinuto = new Date(AHORA.getTime() + 60_000);
    const haceUnMinuto = new Date(AHORA.getTime() - 60_000);

    expect(estaBloqueado({ estado: 'BLOQUEADO', bloqueadoHasta: null }, AHORA)).toBe(true);
    expect(estaBloqueado({ estado: 'ACTIVO', bloqueadoHasta: enUnMinuto }, AHORA)).toBe(true);
    expect(estaBloqueado({ estado: 'ACTIVO', bloqueadoHasta: haceUnMinuto }, AHORA)).toBe(false);
    expect(estaBloqueado({ estado: 'ACTIVO', bloqueadoHasta: AHORA }, AHORA)).toBe(false);
    expect(estaBloqueado({ estado: 'ACTIVO', bloqueadoHasta: null }, AHORA)).toBe(false);
    expect(estaBloqueado({ estado: 'INACTIVO', bloqueadoHasta: null }, AHORA)).toBe(false);
  });
});

describe('B.3 sesiones abiertas', () => {
  test('B.3 describe el navegador y el sistema de cada sesión en palabras', () => {
    const casos: [string | null, string][] = [
      [
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Chrome en Windows',
      ],
      [
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
        'Edge en Windows',
      ],
      [
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
        'Chrome en Android',
      ],
      [
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
        'Safari en iPhone o iPad',
      ],
      [
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
        'Chrome en iPhone o iPad',
      ],
      [
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0',
        'Firefox en Mac',
      ],
      ['curl/8.11.0', 'Navegador desconocido'],
      [null, 'Navegador desconocido'],
    ];

    for (const [agente, esperado] of casos) expect(describirNavegador(agente)).toBe(esperado);
  });
});

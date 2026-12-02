import { describe, expect, test } from 'vitest';

import { revisarSalud, tokenDelMonitorValido } from '@/server/salud';

const TOKEN = 'token-del-monitor-de-al-menos-32-caracteres';

describe('K.14 revisión de salud', () => {
  test('K.14 la revisión de salud responde 200 con la base arriba y 503 con la base caída o lenta', async () => {
    const arriba = await revisarSalud({
      comprobarBase: () => Promise.resolve(),
      detallado: false,
      version: 'abc123',
    });
    expect(arriba).toMatchObject({ codigo: 200, informe: { estado: 'ok' } });

    const caida = await revisarSalud({
      comprobarBase: () => Promise.reject(new Error('conexión rechazada')),
      detallado: false,
      version: 'abc123',
    });
    expect(caida).toMatchObject({ codigo: 503, informe: { estado: 'error' } });

    const lenta = await revisarSalud({
      comprobarBase: () => new Promise(() => undefined),
      detallado: true,
      version: 'abc123',
      esperaMaxima: 50,
    });
    expect(lenta).toMatchObject({
      codigo: 503,
      informe: { estado: 'error', baseDeDatos: 'error', version: 'abc123' },
    });
  });

  test('BASE el detalle de la salud exige el token del monitor', () => {
    expect(tokenDelMonitorValido(`Bearer ${TOKEN}`, TOKEN)).toBe(true);
    expect(tokenDelMonitorValido(`Bearer ${TOKEN}x`, TOKEN)).toBe(false);
    expect(tokenDelMonitorValido('Bearer otro-token-del-mismo-largo-1234567890', TOKEN)).toBe(
      false,
    );
    expect(tokenDelMonitorValido(null, TOKEN)).toBe(false);
    expect(tokenDelMonitorValido('', TOKEN)).toBe(false);
  });
});

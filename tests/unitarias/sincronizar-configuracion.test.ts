import { beforeEach, describe, expect, test, vi } from 'vitest';

import { sincronizarConfiguracionAlIniciar } from '@/server/arranque';

const { baseDePrueba, transaccionDePrueba, registro, sincronizarConfiguracion } = vi.hoisted(() => {
  const transaccionDePrueba = { nombre: 'transacción de prueba' };
  return {
    transaccionDePrueba,
    baseDePrueba: {
      $transaction: vi.fn((trabajo: (tx: unknown) => unknown) => trabajo(transaccionDePrueba)),
    },
    registro: { info: vi.fn(), error: vi.fn() },
    sincronizarConfiguracion: vi.fn(),
  };
});

vi.mock('@/server/db', () => ({ db: baseDePrueba }));
vi.mock('@/server/registro', () => ({ registro }));
vi.mock('@/server/configuracion/sincronizar', () => ({ sincronizarConfiguracion }));

describe('L.4 catálogos, estados y parámetros al iniciar el servidor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('L.4 al iniciar, el servidor copia los catálogos, estados y parámetros a la base en una transacción y registra lo que cambió', async () => {
    sincronizarConfiguracion.mockResolvedValue({ creados: 120, actualizados: 3 });

    await sincronizarConfiguracionAlIniciar();

    expect(baseDePrueba.$transaction).toHaveBeenCalledTimes(1);
    expect(sincronizarConfiguracion).toHaveBeenCalledWith(transaccionDePrueba);
    expect(registro.info).toHaveBeenCalledWith(
      { creados: 120, actualizados: 3 },
      'Catálogos, estados y parámetros copiados a la base',
    );
  });

  test('L.4 si la configuración ya estaba al día, no registra nada', async () => {
    sincronizarConfiguracion.mockResolvedValue({ creados: 0, actualizados: 0 });

    await sincronizarConfiguracionAlIniciar();

    expect(registro.info).not.toHaveBeenCalled();
    expect(registro.error).not.toHaveBeenCalled();
  });

  test('L.1 si la base no responde al iniciar, el servidor sigue y registra el error', async () => {
    const falla = new Error('La base no responde');
    sincronizarConfiguracion.mockRejectedValue(falla);

    await expect(sincronizarConfiguracionAlIniciar()).resolves.toBeUndefined();

    expect(registro.error).toHaveBeenCalledWith(
      { err: falla },
      'No se pudieron copiar los catálogos, estados y parámetros',
    );
  });
});

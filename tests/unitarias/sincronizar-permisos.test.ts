import { beforeEach, describe, expect, test, vi } from 'vitest';

import { sincronizarPermisosAlIniciar } from '@/server/arranque';

const { baseDePrueba, transaccion, registro, sincronizarPermisos } = vi.hoisted(() => {
  const transaccion = { nombre: 'transacción de prueba' };
  return {
    transaccion,
    baseDePrueba: {
      $transaction: vi.fn((trabajo: (tx: typeof transaccion) => unknown) => trabajo(transaccion)),
    },
    registro: { info: vi.fn(), error: vi.fn() },
    sincronizarPermisos: vi.fn(),
  };
});

vi.mock('@/server/db', () => ({ db: baseDePrueba }));
vi.mock('@/server/registro', () => ({ registro }));
vi.mock('@/server/servicios/roles', () => ({ sincronizarPermisos }));

describe('B.2 catálogo de permisos al iniciar el servidor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('B.2 al iniciar, el servidor copia el catálogo de permisos a la base en una transacción y registra lo que cambió', async () => {
    sincronizarPermisos.mockResolvedValue({ creados: 52, actualizados: 0 });

    await sincronizarPermisosAlIniciar();

    expect(baseDePrueba.$transaction).toHaveBeenCalledOnce();
    expect(sincronizarPermisos).toHaveBeenCalledWith(transaccion);
    expect(registro.info).toHaveBeenCalledWith(
      { creados: 52, actualizados: 0 },
      'Catálogo de permisos copiado a la base',
    );
  });

  test('B.2 si el catálogo ya estaba al día, no registra nada', async () => {
    sincronizarPermisos.mockResolvedValue({ creados: 0, actualizados: 0 });

    await sincronizarPermisosAlIniciar();

    expect(registro.info).not.toHaveBeenCalled();
    expect(registro.error).not.toHaveBeenCalled();
  });

  test('B.2 si la base no responde al iniciar, el servidor sigue y registra el error', async () => {
    const falla = new Error('La base no responde');
    sincronizarPermisos.mockRejectedValue(falla);

    await expect(sincronizarPermisosAlIniciar()).resolves.toBeUndefined();

    expect(registro.error).toHaveBeenCalledWith(
      { err: falla },
      'No se pudo copiar el catálogo de permisos a la base',
    );
  });
});

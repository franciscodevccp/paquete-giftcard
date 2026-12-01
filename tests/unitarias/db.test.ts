import { afterEach, describe, expect, test, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('BASE cliente de la base de datos', () => {
  test('BASE importar el cliente no exige el entorno; usarlo sí', async () => {
    vi.resetModules();
    vi.stubEnv('ENTORNO', undefined);
    vi.stubEnv('DATABASE_URL', undefined);

    // Importar no valida ni conecta: así `next build` carga las páginas sin variables.
    const { db } = await import('@/server/db');

    // El primer uso valida el entorno antes de crear el cliente.
    expect(() => db.$queryRaw).toThrow('La configuración del entorno no es válida');
  });
});

import { readFileSync } from 'node:fs';

import { parse } from 'dotenv';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const ejemplo = parse(readFileSync('.env.example', 'utf8'));

/** Deja en `process.env` exactamente la configuración de ejemplo, con los cambios indicados. */
function prepararEntorno(cambios: Record<string, string> = {}) {
  for (const [variable, valor] of Object.entries({ ...ejemplo, ...cambios })) {
    vi.stubEnv(variable, valor);
  }
}

async function iniciar() {
  const { validarEntornoAlIniciar } = await import('@/server/arranque');
  validarEntornoAlIniciar();
}

describe('BASE arranque del servidor', () => {
  const salida = vi.spyOn(process, 'exit');
  const consola = vi.spyOn(console, 'error');

  beforeEach(() => {
    // Módulo nuevo en cada prueba: el entorno validado queda guardado dentro del módulo.
    vi.resetModules();
    salida.mockImplementation(() => undefined as never);
    consola.mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    salida.mockReset();
    consola.mockReset();
  });

  test('BASE el servidor no inicia si falta una variable obligatoria', async () => {
    prepararEntorno({ DATABASE_URL: '', BETTER_AUTH_SECRET: 'secreto-que-no-debe-aparecer' });

    await iniciar();

    expect(salida).toHaveBeenCalledWith(1);
    const mensaje = String(consola.mock.calls[0]?.[0]);
    expect(mensaje).toContain('DATABASE_URL: es obligatoria');
    expect(mensaje).toContain('BETTER_AUTH_SECRET: debe tener al menos 32 caracteres');
    expect(mensaje).not.toContain('secreto-que-no-debe-aparecer');
  });

  test('BASE el servidor inicia con la configuración de .env.example', async () => {
    prepararEntorno();

    await iniciar();

    expect(salida).not.toHaveBeenCalled();
    expect(consola).not.toHaveBeenCalled();
  });
});

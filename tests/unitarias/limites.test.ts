import { describe, expect, test } from 'vitest';

import { ErrorLimiteExcedido } from '@/server/errores';
import { crearLimitador, LIMITES } from '@/server/limites';

describe('BASE límite de peticiones', () => {
  test('BASE el límite de peticiones rechaza al superar el máximo y dice cuánto esperar', async () => {
    const limitar = crearLimitador({ puntos: 2, segundos: 600 }, 'prueba');

    await limitar('usuario-1');
    await limitar('usuario-1');
    const rechazo = await limitar('usuario-1').catch((error: unknown) => error);

    expect(rechazo).toBeInstanceOf(ErrorLimiteExcedido);
    const error = rechazo as ErrorLimiteExcedido;
    expect(error.tipo).toBe('LIMITE_EXCEDIDO');
    expect(error.msAntesDeReintentar).toBeGreaterThan(0);
    expect(error.mensajeParaUsuario).toBe(
      'Hizo demasiadas solicitudes. Espere 10 minutos e intente de nuevo.',
    );
    // Cada clave (una IP o un usuario) tiene su propio contador.
    await expect(limitar('usuario-2')).resolves.toBeUndefined();
  });

  test('BASE los límites son los de docs/08', () => {
    expect(LIMITES).toEqual({
      ingreso: { puntos: 10, segundos: 900 },
      recuperacion: { puntos: 5, segundos: 3600 },
      subida: { puntos: 60, segundos: 3600 },
      exportacion: { puntos: 30, segundos: 3600 },
    });
  });
});

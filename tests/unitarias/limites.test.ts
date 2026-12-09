import { describe, expect, test } from 'vitest';

import { ErrorLimiteExcedido } from '@/server/errores';
import { crearLimitador, crearLimitadorDeFallos, LIMITES } from '@/server/limites';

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

  test('BASE el límite de fallos solo cuenta los intentos fallidos', async () => {
    const limite = crearLimitadorDeFallos({ puntos: 2, segundos: 900 }, 'prueba-fallos');

    // Comprobar no descuenta.
    for (let i = 0; i < 5; i++) await limite.comprobar('10.0.0.1');
    await limite.contarFallo('10.0.0.1');
    await limite.comprobar('10.0.0.1');
    await limite.contarFallo('10.0.0.1');

    const rechazo = await limite.comprobar('10.0.0.1').catch((error: unknown) => error);
    expect(rechazo).toBeInstanceOf(ErrorLimiteExcedido);
    expect((rechazo as ErrorLimiteExcedido).mensajeParaUsuario).toBe(
      'Hizo demasiadas solicitudes. Espere 15 minutos e intente de nuevo.',
    );
    // Otro fallo con el límite agotado no lanza, y otra IP sigue libre.
    await expect(limite.contarFallo('10.0.0.1')).resolves.toBeUndefined();
    await expect(limite.comprobar('10.0.0.2')).resolves.toBeUndefined();
  });

  test('BASE los límites son los de docs/08', () => {
    expect(LIMITES).toEqual({
      ingreso: { puntos: 10, segundos: 900 },
      recuperacion: { puntos: 5, segundos: 3600 },
      subida: { puntos: 60, segundos: 3600 },
      exportacion: { puntos: 30, segundos: 3600 },
      verificacion: { puntos: 60, segundos: 3600 },
      alertaDePrueba: { puntos: 10, segundos: 3600 },
    });
  });
});

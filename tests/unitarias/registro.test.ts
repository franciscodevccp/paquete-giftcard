import { describe, expect, test } from 'vitest';

import { crearRegistro, TEXTO_OCULTO } from '@/server/registro';

describe('BASE registro del servidor', () => {
  test('BASE el registro del servidor oculta contraseñas, claves, tokens y cookies', () => {
    const lineas: string[] = [];
    const registro = crearRegistro({
      destino: { write: (linea: string) => void lineas.push(linea) },
      nivel: 'info',
    });

    registro.info(
      {
        password: 'clave-raiz',
        usuario: { nombre: 'Ana Pérez', clave: 'clave-anidada', token: 'token-anidado' },
        peticion: { headers: { cookie: 'sesion=cookie-secreta', authorization: 'Bearer x' } },
        tarjeta: { identificador: 'GC-0001', pin: '1234', codigoCanje: 'CANJE-99' },
      },
      'Prueba de registro',
    );

    expect(lineas).toHaveLength(1);
    const salida = JSON.parse(lineas[0] ?? '{}') as Record<string, Record<string, unknown>>;
    expect(salida.password).toBe(TEXTO_OCULTO);
    expect(salida.usuario).toEqual({
      nombre: 'Ana Pérez',
      clave: TEXTO_OCULTO,
      token: TEXTO_OCULTO,
    });
    expect(salida.peticion?.headers).toEqual({ cookie: TEXTO_OCULTO, authorization: TEXTO_OCULTO });
    expect(salida.tarjeta).toEqual({
      identificador: 'GC-0001',
      pin: TEXTO_OCULTO,
      codigoCanje: TEXTO_OCULTO,
    });
    for (const secreto of ['clave-raiz', 'clave-anidada', 'token-anidado', 'cookie-secreta']) {
      expect(lineas[0]).not.toContain(secreto);
    }
  });
});

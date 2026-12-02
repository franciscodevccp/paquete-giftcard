import { describe, expect, test } from 'vitest';

import { avisoDeBloqueo, esquemaDeIngreso, rutaDeRetornoSegura } from '@/lib/acceso';

describe('B.5 formulario de ingreso', () => {
  test('B.5 el ingreso pide correo y contraseña, con mensajes junto a cada campo', () => {
    const vacio = esquemaDeIngreso.safeParse({ correo: '', clave: '' });
    expect(vacio.success).toBe(false);
    expect(vacio.error?.flatten().fieldErrors).toEqual({
      correo: ['Ingrese su correo.'],
      clave: ['Ingrese su contraseña.'],
    });

    const correoInvalido = esquemaDeIngreso.safeParse({ correo: 'no-es-correo', clave: 'x' });
    expect(correoInvalido.error?.flatten().fieldErrors).toEqual({
      correo: ['Ingrese un correo válido.'],
    });

    expect(
      esquemaDeIngreso.parse({ correo: '  rendidora@ejemplo.cl ', clave: ' clave con espacios ' }),
    ).toEqual({ correo: 'rendidora@ejemplo.cl', clave: ' clave con espacios ' });
  });

  test('B.3 RN-112 el aviso de bloqueo usa los parámetros', () => {
    expect(avisoDeBloqueo(5, 15)).toBe(
      'Después de 5 intentos fallidos seguidos, la cuenta se bloquea por 15 minutos.',
    );
  });
});

describe('BASE retorno después de ingresar', () => {
  test('BASE vuelve a la pantalla pedida de la plataforma, con su consulta', () => {
    expect(rutaDeRetornoSegura('/tarjetas?estado=ACTIVA&pagina=2')).toBe(
      '/tarjetas?estado=ACTIVA&pagina=2',
    );
    expect(rutaDeRetornoSegura('/sin-permiso')).toBe('/sin-permiso');
  });

  test('BASE nunca lleva a otro sitio ni de vuelta a /ingresar', () => {
    for (const volver of [
      undefined,
      null,
      '',
      'https://otro-sitio.cl/inicio',
      '//otro-sitio.cl',
      '/\\otro-sitio.cl',
      '/\t/otro-sitio.cl',
      'javascript:alert(1)',
      '/ingresar',
      '/ingresar?volver=/inicio',
      '/api/salud',
    ]) {
      expect(rutaDeRetornoSegura(volver)).toBe('/inicio');
    }
  });
});

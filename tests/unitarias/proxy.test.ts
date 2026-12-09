import { NextRequest } from 'next/server';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { proxy } from '@/proxy';

/**
 * El interceptor de peticiones (src/proxy.ts) en la DEMO (T14.2): `robots.txt` sin sesión y la
 * cabecera para los buscadores. El ambiente y la sesión son de mentira: sin base ni configuración.
 */
const prueba = vi.hoisted(() => ({ ambiente: 'demo' as 'desarrollo' | 'demo' | 'produccion' }));

vi.mock('@/server/entorno', () => ({
  entorno: () => ({ ENTORNO: prueba.ambiente, APP_URL: 'https://demo.ejemplo.cl' }),
}));
vi.mock('@/server/acceso', () => ({ validarSesion: () => Promise.resolve(null) }));
vi.mock('@/server/registro', () => ({ registro: { error: vi.fn() } }));

const peticion = (ruta: string) => new NextRequest(`https://demo.ejemplo.cl${ruta}`);

afterEach(() => {
  prueba.ambiente = 'demo';
});

describe('BASE señales de la DEMO en cada respuesta', () => {
  test('BASE en la DEMO, robots.txt se entrega sin sesión y pide no indexarse', async () => {
    const respuesta = await proxy(peticion('/robots.txt'));

    expect(respuesta.headers.get('location')).toBeNull();
    expect(respuesta.headers.get('x-middleware-next')).toBe('1');
    expect(respuesta.headers.get('x-robots-tag')).toBe('noindex, nofollow');
  });

  test('BASE en la DEMO, también la redirección a /ingresar pide no indexarse', async () => {
    const respuesta = await proxy(peticion('/tarjetas'));

    expect(respuesta.status).toBe(307);
    expect(respuesta.headers.get('location')).toBe(
      'https://demo.ejemplo.cl/ingresar?volver=%2Ftarjetas',
    );
    expect(respuesta.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(respuesta.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
  });

  test('BASE fuera de la DEMO, las respuestas no llevan la cabecera de los buscadores', async () => {
    for (const ambiente of ['desarrollo', 'produccion'] as const) {
      prueba.ambiente = ambiente;
      for (const ruta of ['/robots.txt', '/ingresar', '/tarjetas']) {
        const respuesta = await proxy(peticion(ruta));
        expect(respuesta.headers.get('x-robots-tag'), `${ambiente} ${ruta}`).toBeNull();
      }
    }
  });
});

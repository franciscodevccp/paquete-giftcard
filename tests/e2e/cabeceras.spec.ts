import { expect, test } from '@playwright/test';

import { SIN_SESION } from './utilidades/sesion';

// Se comprueban en `/ingresar`, que se ve sin sesión: así corren también contra la DEMO.
test.use({ storageState: SIN_SESION });

function nonceDe(politica: string | undefined): string | undefined {
  return /'nonce-([^']+)'/.exec(politica ?? '')?.[1];
}

test.describe('B.6 cabeceras de seguridad', () => {
  test('B.6 una petición por HTTP redirige a HTTPS', async ({ request, baseURL }) => {
    test.skip(!baseURL?.startsWith('https://'), 'Solo contra un servidor con HTTPS, como la DEMO');
    const https = baseURL ?? '';

    const respuesta = await request.get(`${https.replace('https://', 'http://')}/ingresar`, {
      maxRedirects: 0,
    });

    expect(respuesta.status()).toBe(301);
    expect(respuesta.headers()['location']).toBe(`${https}/ingresar`);
  });

  test('B.6 las respuestas llevan HSTS y las cabeceras de seguridad', async ({ page }) => {
    const bloqueos: string[] = [];
    page.on('console', (mensaje) => {
      if (/Content.Security.Policy/i.test(mensaje.text())) bloqueos.push(mensaje.text());
    });

    const respuesta = await page.goto('/ingresar');
    const cabeceras = respuesta?.headers() ?? {};

    expect(cabeceras['strict-transport-security']).toBe('max-age=31536000; includeSubDomains');
    expect(cabeceras['x-content-type-options']).toBe('nosniff');
    expect(cabeceras['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(cabeceras['permissions-policy']).toContain('camera=(self)');
    expect(cabeceras['x-powered-by']).toBeUndefined();
    expect(cabeceras['content-security-policy']).toMatch(
      /script-src 'self' 'nonce-[^']+' 'strict-dynamic'/,
    );
    expect(cabeceras['content-security-policy']).toContain("frame-ancestors 'none'");

    // Con la política activa la página funciona: el formulario valida en el navegador y la
    // política no bloquea nada.
    await expect(page.getByRole('heading', { level: 1, name: 'Ingresar' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ingresar' })).toBeEnabled();
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await expect(page.getByText('Ingrese su correo.')).toBeVisible();
    expect(bloqueos).toEqual([]);
  });

  test('B.6 cada respuesta trae un nonce distinto, y los scripts de la página lo llevan', async ({
    request,
  }) => {
    const primera = nonceDe((await request.get('/ingresar')).headers()['content-security-policy']);
    const segunda = nonceDe((await request.get('/ingresar')).headers()['content-security-policy']);
    expect(primera).toBeTruthy();
    expect(segunda).toBeTruthy();
    expect(primera).not.toBe(segunda);

    // Todo script que envía el servidor lleva el nonce de su respuesta. Los que esos scripts cargan
    // después no lo necesitan: los autoriza 'strict-dynamic'.
    const respuesta = await request.get('/ingresar');
    const nonce = nonceDe(respuesta.headers()['content-security-policy']);
    const scripts = (await respuesta.text()).match(/<script\b[^>]*>/g) ?? [];

    expect(scripts.length).toBeGreaterThan(0);
    for (const script of scripts) expect(script).toContain(`nonce="${nonce}"`);
  });
});

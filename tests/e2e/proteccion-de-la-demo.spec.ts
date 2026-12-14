import { expect, test } from '@playwright/test';

import { SIN_SESION } from './utilidades/sesion';

/**
 * Señales de la DEMO (T14.2; docs/09-datos-demo.md, «Señales visibles de que es una DEMO»). Se
 * comprueban sin sesión, así que corren también contra la DEMO (`E2E_URL`): allí la plataforma pide
 * no indexarse y avisa el reinicio diario; en el equipo, que es desarrollo, no.
 */
test.use({ storageState: SIN_SESION });

const LEYENDA = 'Ambiente de demostración con datos ficticios';

test.describe('BASE señales de la DEMO', () => {
  test('BASE robots.txt se entrega sin sesión, y en la DEMO la plataforma pide no indexarse y avisa el reinicio', async ({
    page,
    request,
  }) => {
    const robots = await request.get('/robots.txt', { maxRedirects: 0 });
    expect(robots.status()).toBe(200);
    expect(robots.headers()['content-type']).toContain('text/plain');
    const reglas = await robots.text();

    const respuesta = await page.goto('/ingresar');
    await expect(page.getByRole('heading', { level: 1, name: 'Ingresar' })).toBeVisible();
    const esLaDemo = (await page.getByText(LEYENDA).count()) > 0;
    const indicacion = page.locator('meta[name="robots"]');

    if (esLaDemo) {
      expect(reglas).toMatch(/^Disallow: \/$/m);
      expect(respuesta?.headers()['x-robots-tag']).toBe('noindex, nofollow');
      await expect(indicacion).toHaveAttribute('content', 'noindex, nofollow');
      await expect(page.locator('[data-aviso="reinicio-de-la-demo"]')).toContainText(
        'Los datos de demostración se restablecen cada día a las 03:00',
      );
    } else {
      expect(reglas).toMatch(/^Allow: \/$/m);
      expect(reglas).not.toContain('Disallow');
      expect(respuesta?.headers()['x-robots-tag']).toBeUndefined();
      await expect(indicacion).toHaveCount(0);
      await expect(page.locator('[data-aviso="reinicio-de-la-demo"]')).toHaveCount(0);
    }
  });
});

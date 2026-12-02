import { expect, test } from '@playwright/test';

import { credencialesDePrueba, MOTIVO_SIN_CREDENCIALES } from './utilidades/sesion';

test.describe('BASE páginas de estado', () => {
  test('BASE la página sin permiso lo explica y lleva a Inicio', async ({ page }) => {
    test.skip(!credencialesDePrueba(), MOTIVO_SIN_CREDENCIALES);
    await page.goto('/sin-permiso');

    await expect(
      page.getByRole('heading', { level: 1, name: 'No tiene permiso para esta acción' }),
    ).toBeVisible();
    await expect(page.getByRole('main').getByRole('link', { name: 'Ir a Inicio' })).toHaveAttribute(
      'href',
      '/inicio',
    );
  });

  test('BASE una dirección inexistente responde «No encontramos lo que busca» dentro de la estructura', async ({
    page,
  }) => {
    test.skip(!credencialesDePrueba(), MOTIVO_SIN_CREDENCIALES);
    const respuesta = await page.goto('/tarjetas/no-existe');

    expect(respuesta?.status()).toBe(404);
    await expect(
      page.getByRole('heading', { level: 1, name: 'No encontramos lo que busca' }),
    ).toBeVisible();
    await expect(page.getByRole('contentinfo').getByRole('link')).toHaveAttribute(
      'href',
      /^mailto:.+@.+/,
    );
  });

  test('BASE la página de mantención avisa que la plataforma está en mantención', async ({
    page,
  }) => {
    await page.goto('/mantencion');

    await expect(
      page.getByRole('heading', { level: 1, name: 'La plataforma está en mantención' }),
    ).toBeVisible();
  });
});

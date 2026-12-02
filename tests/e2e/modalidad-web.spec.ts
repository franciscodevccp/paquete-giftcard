import { expect, test } from '@playwright/test';

import { SIN_SESION } from './utilidades/sesion';

const NOMBRE = 'Plataforma de gestión de tarjetas Gift Card';

// Sin sesión, la dirección de la plataforma lleva a la pantalla de ingreso.
test.use({ storageState: SIN_SESION });

test('A.1 la plataforma se abre en un navegador sin complementos', async ({ page }) => {
  const respuesta = await page.goto('/');

  expect(respuesta?.status()).toBe(200);
  await expect(page).toHaveURL(/\/ingresar$/);
  await expect(page).toHaveTitle(`Ingresar · ${NOMBRE}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Ingresar' })).toBeVisible();
  await expect(page.getByText(NOMBRE)).toBeVisible();
  // Sin complementos: la página no incrusta objetos que exijan instalar algo en el navegador.
  await expect(page.locator('object, embed, applet')).toHaveCount(0);
});

test('A.3 la plataforma se sirve alojada en su dirección pública, por HTTPS', async ({
  page,
  baseURL,
}) => {
  test.skip(!baseURL?.startsWith('https://'), 'Solo contra la DEMO publicada');

  const respuesta = await page.goto('/');

  expect(respuesta?.status()).toBe(200);
  expect(new URL(page.url()).protocol).toBe('https:');
  await expect(page).toHaveTitle(new RegExp(NOMBRE));
});

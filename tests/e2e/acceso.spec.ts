import { expect, test, type Page } from '@playwright/test';

import { credencialesDePrueba, MOTIVO_SIN_CREDENCIALES, SIN_SESION } from './utilidades/sesion';

// Estas pruebas parten sin sesión.
test.use({ storageState: SIN_SESION });

async function ingresar(page: Page, correo: string, clave: string) {
  // El botón se activa cuando el formulario ya responde en el navegador.
  await expect(page.getByRole('button', { name: 'Ingresar' })).toBeEnabled();
  await page.getByLabel('Correo').fill(correo);
  await page.getByLabel('Contraseña').fill(clave);
  await page.getByRole('button', { name: 'Ingresar' }).click();
}

test.describe('B.5 inicio de sesión', () => {
  test('B.5 el ingreso pide correo y contraseña, y lleva a Inicio', async ({ page }) => {
    const credenciales = credencialesDePrueba();
    test.skip(!credenciales, MOTIVO_SIN_CREDENCIALES);
    if (!credenciales) return;

    await page.goto('/ingresar');
    await expect(page.getByRole('heading', { level: 1, name: 'Ingresar' })).toBeVisible();
    await expect(page.getByLabel('Correo')).toHaveAttribute('type', 'email');
    await expect(page.getByLabel('Contraseña')).toHaveAttribute('type', 'password');

    await ingresar(page, credenciales.correo, credenciales.clave);

    await expect(page).toHaveURL(/\/inicio$/);
    await expect(page.getByRole('heading', { level: 1, name: /^Bienvenido, / })).toBeVisible();
  });

  test('B.5 con datos incorrectos responde «Correo o contraseña incorrectos.»', async ({
    page,
  }) => {
    await page.goto('/ingresar');
    await ingresar(page, 'nadie@ejemplo.cl', 'una-clave-cualquiera');

    await expect(
      page.getByRole('alert').filter({ hasText: 'Correo o contraseña incorrectos.' }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/ingresar$/);
    await expect(page.getByLabel('Contraseña')).toHaveValue('');
  });

  test('B.3 sin sesión, la plataforma lleva a /ingresar y después a la pantalla pedida', async ({
    page,
  }) => {
    const credenciales = credencialesDePrueba();
    test.skip(!credenciales, MOTIVO_SIN_CREDENCIALES);
    if (!credenciales) return;

    await page.goto('/sin-permiso');
    await expect(page).toHaveURL(/\/ingresar\?volver=%2Fsin-permiso$/);

    await ingresar(page, credenciales.correo, credenciales.clave);

    await expect(page).toHaveURL(/\/sin-permiso$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'No tiene permiso para esta acción' }),
    ).toBeVisible();
  });

  test('B.5 al cerrar sesión vuelve a /ingresar y la plataforma pide ingresar de nuevo', async ({
    page,
  }) => {
    const credenciales = credencialesDePrueba();
    test.skip(!credenciales, MOTIVO_SIN_CREDENCIALES);
    if (!credenciales) return;

    await page.goto('/ingresar');
    await ingresar(page, credenciales.correo, credenciales.clave);
    await expect(page).toHaveURL(/\/inicio$/);

    await page.getByRole('banner').getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/ingresar$/);

    await page.goto('/inicio');
    await expect(page).toHaveURL(/\/ingresar\?volver=%2Finicio$/);
  });
});

import { expect, test, type Page } from '@playwright/test';

import {
  codigoDelEnlaceDeRecuperacion,
  correoDePrueba,
  crearUsuarioDePrueba,
  hayBaseLocal,
  MOTIVO_SIN_BASE_LOCAL,
} from './utilidades/datos';
import { credencialesDePrueba, SIN_SESION } from './utilidades/sesion';

// Estas pruebas parten sin sesión. Las que cambian contraseñas usan cuentas propias.
test.use({ storageState: SIN_SESION });

const CLAVE = 'clave-de-prueba-larga';
const CLAVE_NUEVA = 'otra-clave-bastante-larga';
const RESPUESTA =
  'Si el correo corresponde a una cuenta, le enviamos un enlace para crear una nueva contraseña. El enlace vence en 30 minutos y sirve una sola vez.';

async function ingresar(page: Page, correo: string, clave: string) {
  await page.goto('/ingresar');
  await expect(page.getByRole('button', { name: 'Ingresar' })).toBeEnabled();
  await page.getByLabel('Correo').fill(correo);
  await page.getByLabel('Contraseña').fill(clave);
  await page.getByRole('button', { name: 'Ingresar' }).click();
}

async function pedirEnlace(page: Page, correo: string) {
  await page.goto('/recuperar-acceso');
  await expect(page.getByRole('button', { name: 'Enviar enlace' })).toBeEnabled();
  await page.getByLabel('Correo').fill(correo);
  await page.getByRole('button', { name: 'Enviar enlace' }).click();
  await expect(page.getByRole('status')).toHaveText(RESPUESTA);
}

test.describe('B.7 contraseñas y recuperación de acceso', () => {
  test('B.7 la respuesta de recuperación es idéntica exista o no el correo', async ({ page }) => {
    await ingresar(page, 'nadie@ejemplo.cl', 'una-clave-cualquiera');
    await page.getByRole('link', { name: '¿Olvidó su contraseña?' }).click();
    await expect(page).toHaveURL(/\/recuperar-acceso$/);

    await pedirEnlace(page, 'nadie@ejemplo.cl');
    const conCuenta = credencialesDePrueba()?.correo;
    if (conCuenta) await pedirEnlace(page, conCuenta);
  });

  test('B.7 la persona recupera su acceso con el enlace, que sirve una sola vez', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    const correo = correoDePrueba('recupera', informacion.project.name);
    crearUsuarioDePrueba(correo, CLAVE);

    await pedirEnlace(page, correo);
    const enlace = `/restablecer-clave#token=${encodeURIComponent(codigoDelEnlaceDeRecuperacion(correo))}`;

    await page.goto(enlace);
    await page.getByLabel('Contraseña nueva', { exact: true }).fill(CLAVE_NUEVA);
    await page.getByLabel('Repita la contraseña nueva').fill(CLAVE_NUEVA);
    await page.getByRole('button', { name: 'Guardar contraseña' }).click();

    await expect(page).toHaveURL(/\/ingresar\?aviso=clave-restablecida$/);
    await expect(page.getByRole('status')).toHaveText(
      'Su contraseña se cambió. Ingrese con la nueva contraseña.',
    );
    await ingresar(page, correo, CLAVE_NUEVA);
    await expect(page).toHaveURL(/\/inicio$/);

    // El mismo enlace ya no sirve.
    await page.context().clearCookies();
    await page.goto(enlace);
    await page.getByLabel('Contraseña nueva', { exact: true }).fill('una-tercera-clave-larga');
    await page.getByLabel('Repita la contraseña nueva').fill('una-tercera-clave-larga');
    await page.getByRole('button', { name: 'Guardar contraseña' }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'El enlace no es válido o ya venció' }),
    ).toBeVisible();
  });

  test('B.7 quien debe cambiar su contraseña la cambia antes de usar la plataforma', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    const correo = correoDePrueba('primer-ingreso', informacion.project.name);
    crearUsuarioDePrueba(correo, CLAVE, { debeCambiarClave: true });

    await ingresar(page, correo, CLAVE);
    await expect(page).toHaveURL(/\/cambiar-clave$/);
    await page.goto('/inicio');
    await expect(page).toHaveURL(/\/cambiar-clave$/);

    await expect(page.getByRole('button', { name: 'Cambiar contraseña' })).toBeEnabled();
    await page.getByLabel('Contraseña actual').fill(CLAVE);
    await page.getByLabel('Contraseña nueva', { exact: true }).fill(CLAVE_NUEVA);
    await page.getByLabel('Repita la contraseña nueva').fill(CLAVE_NUEVA);
    await page.getByRole('button', { name: 'Cambiar contraseña' }).click();

    await expect(page).toHaveURL(/\/inicio$/);
    await expect(page.getByRole('heading', { level: 1, name: /^Bienvenido, / })).toBeVisible();
  });

  test('B.7 el usuario cambia su contraseña en Mi cuenta', async ({ page }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    const correo = correoDePrueba('mi-cuenta', informacion.project.name);
    crearUsuarioDePrueba(correo, CLAVE);

    await ingresar(page, correo, CLAVE);
    await page.getByRole('banner').getByRole('link', { name: 'Mi cuenta' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Mi cuenta' })).toBeVisible();
    await expect(page.getByRole('main')).toContainText(correo);

    await expect(page.getByRole('button', { name: 'Cambiar contraseña' })).toBeEnabled();
    await page.getByLabel('Contraseña actual').fill('una-clave-equivocada');
    await page.getByLabel('Contraseña nueva', { exact: true }).fill(CLAVE_NUEVA);
    await page.getByLabel('Repita la contraseña nueva').fill(CLAVE_NUEVA);
    await page.getByRole('button', { name: 'Cambiar contraseña' }).click();
    await expect(page.getByText('La contraseña actual no es correcta.')).toBeVisible();

    await page.getByLabel('Contraseña actual').fill(CLAVE);
    await page.getByRole('button', { name: 'Cambiar contraseña' }).click();
    await expect(page).toHaveURL(/\/mi-cuenta\?aviso=clave-cambiada$/);
    await expect(page.getByRole('status')).toHaveText(
      'Su contraseña se cambió. Se cerraron sus demás sesiones.',
    );
    // La sesión de esta pantalla sigue abierta.
    await page.goto('/inicio');
    await expect(page).toHaveURL(/\/inicio$/);
  });
});

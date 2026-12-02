import { expect, test, type Page } from '@playwright/test';

import { credencialesDePrueba, MOTIVO_SIN_CREDENCIALES } from './utilidades/sesion';

/** Anchos que exige la tarea T0.3: teléfono, tableta y escritorio. */
const ANCHOS = [1280, 768, 360];

/** Bajo este ancho el menú lateral pasa a ser un panel deslizable (src/hooks/use-mobile.ts). */
const ANCHO_DE_TELEFONO = 768;

async function comprobarEstructura(page: Page, ancho: number) {
  await expect(
    page.getByRole('heading', { level: 1, name: 'No tiene permiso para esta acción' }),
  ).toBeVisible();
  await expect(page.getByRole('banner')).toContainText(
    'Plataforma de gestión de tarjetas Gift Card',
  );
  // El pie ofrece el correo de soporte del ambiente (CORREO_SOPORTE).
  await expect(page.getByRole('contentinfo').getByRole('link')).toHaveAttribute(
    'href',
    /^mailto:.+@.+/,
  );

  // Ninguna pantalla requiere desplazamiento horizontal de la página completa (O.7).
  const desborde = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(desborde).toBeLessThanOrEqual(0);

  const menu = page.getByRole('navigation', { name: 'Menú principal' });
  const botonDelMenu = page.getByRole('banner').getByRole('button', {
    name: 'Abrir o cerrar el menú',
  });

  if (ancho < ANCHO_DE_TELEFONO) {
    // En el teléfono el menú se abre desde la barra superior, con controles de 44 píxeles o más.
    await expect(menu).toBeHidden();
    expect((await botonDelMenu.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await botonDelMenu.click();
    const tarjetas = menu.getByRole('link', { name: 'Tarjetas' });
    await expect(tarjetas).toBeVisible();
    expect((await tarjetas.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    return;
  }

  // En pantallas anchas el menú está a la vista y se pliega a solo iconos.
  await expect(menu.getByRole('link', { name: 'Tarjetas' })).toBeVisible();
  const anchoAbierto = (await menu.boundingBox())?.width ?? 0;
  await botonDelMenu.click();
  await expect.poll(async () => (await menu.boundingBox())?.width ?? 0).toBeLessThan(anchoAbierto);
  await botonDelMenu.click();
  await expect.poll(async () => (await menu.boundingBox())?.width ?? 0).toBe(anchoAbierto);
}

test.describe('O.7 estructura de la plataforma', () => {
  // La estructura se ve dentro de la plataforma, con la sesión de la preparación.
  test.skip(!credencialesDePrueba(), MOTIVO_SIN_CREDENCIALES);

  test('O.7 la estructura se usa bien a 360, 768 y 1.280 píxeles de ancho', async ({
    page,
  }, informacion) => {
    test.skip(
      informacion.project.name !== 'escritorio',
      'Los tres anchos se prueban en escritorio',
    );

    for (const ancho of ANCHOS) {
      await page.setViewportSize({ width: ancho, height: 800 });
      await page.goto('/sin-permiso');
      await comprobarEstructura(page, ancho);
    }
  });

  test('O.7 la estructura se usa bien en el teléfono', async ({ page }, informacion) => {
    test.skip(informacion.project.name === 'escritorio', 'Solo en los perfiles de teléfono');

    await page.goto('/sin-permiso');
    await comprobarEstructura(page, page.viewportSize()?.width ?? 0);
  });
});

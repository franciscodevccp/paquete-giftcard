import { expect, test } from '@playwright/test';

import { credencialesDePrueba, MOTIVO_SIN_CREDENCIALES } from './utilidades/sesion';

/**
 * Administración de unidades y centros de responsabilidad (T1.3). Hasta que la tarea T1.4 asigne
 * roles, ninguna cuenta tiene el permiso `admin.unidades`, así que el servidor responde «sin
 * permiso» en cada pantalla aunque se escriba la dirección a mano. T1.4 amplía esta prueba con el
 * flujo del administrador: crear una residencia, verla en el árbol y cargar un archivo.
 */
const PANTALLAS = [
  '/administracion',
  '/administracion/unidades',
  '/administracion/unidades/nueva',
  '/administracion/unidades/carga-masiva',
  '/administracion/centros-responsabilidad',
  '/administracion/centros-responsabilidad/nuevo',
];

test.describe('J.9 administración de unidades', () => {
  test('J.9 sin el permiso de administración, cada pantalla responde «No tiene permiso para esta acción»', async ({
    page,
  }) => {
    test.skip(!credencialesDePrueba(), MOTIVO_SIN_CREDENCIALES);

    for (const pantalla of PANTALLAS) {
      await page.goto(pantalla);

      await expect(page, pantalla).toHaveURL(/\/sin-permiso$/);
      await expect(
        page.getByRole('heading', { level: 1, name: 'No tiene permiso para esta acción' }),
      ).toBeVisible();
    }
  });
});

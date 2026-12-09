import { expect, test, type Locator, type Page } from '@playwright/test';

import { hayBaseLocal, MOTIVO_SIN_BASE_LOCAL } from './utilidades/datos';
import { sinDesbordeHorizontal, sufijoDePrueba } from './utilidades/plataforma';

/**
 * Flujos de aprobación (T5.1: G.1, L.3, J.12), con la sesión del administrador de la semilla. Cada
 * perfil crea su propio flujo, con un nombre y una prioridad suyos, y lo desactiva al terminar: así
 * su prioridad queda libre para la corrida siguiente.
 */

/** Como `elegir`, pero dentro de `grupo`: los niveles repiten las etiquetas de sus campos. */
async function elegirEn(page: Page, grupo: Locator, etiqueta: string, opcion: string) {
  await grupo.getByLabel(etiqueta, { exact: true }).click();
  await page.getByRole('option', { name: opcion, exact: true }).click();
  await expect(page.getByRole('listbox')).toHaveCount(0);
}

test.describe('G.1 L.3 J.12 flujos de aprobación', () => {
  test('G.1 L.3 J.12 el administrador crea un flujo de tres niveles con sus condiciones, lo edita y lo desactiva sin programar, y queda en el historial', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    // Recorre cuatro pantallas y guarda dos veces: con el equipo cargado pasa de los 30 s, y la
    // primera vez el servidor de desarrollo compila cada pantalla.
    test.slow();
    const sufijo = sufijoDePrueba(informacion.project.name);
    const nombre = `Flujo de prueba ${sufijo}`;
    // Al azar entre 100 y 999: dos flujos activos no comparten la prioridad, y los de la semilla
    // usan 1 y 10.
    const prioridad = String(100 + Math.floor(Math.random() * 900));
    const principal = page.getByRole('main');
    const nivel = (numero: number) => page.getByRole('group', { name: `Nivel ${numero}` });

    // Desde Administración llega al listado, que muestra los flujos de la semilla. Cada vez se
    // espera la dirección: el servidor de desarrollo puede tardar en compilar la pantalla.
    await page.goto('/administracion');
    await expect(principal.getByRole('link', { name: /^Flujos de aprobación/ })).toBeVisible();
    await sinDesbordeHorizontal(page);
    await principal.getByRole('link', { name: /^Flujos de aprobación/ }).click();
    await page.waitForURL((url) => url.pathname === '/administracion/flujos');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Flujos de aprobación' }),
    ).toBeVisible();
    const listado = page.getByRole('table', { name: 'Flujos de aprobación' });
    await expect(listado.getByRole('link', { name: 'General', exact: true })).toBeVisible();
    await expect(listado.getByRole('link', { name: 'Monto alto', exact: true })).toBeVisible();
    await sinDesbordeHorizontal(page);

    await page.getByRole('link', { name: 'Nuevo flujo' }).click();
    await page.waitForURL((url) => url.pathname === '/administracion/flujos/nuevo');
    const crear = page.getByRole('button', { name: 'Crear flujo' });
    await expect(crear).toBeEnabled();
    await page.getByLabel('Nombre del flujo', { exact: true }).fill(nombre);
    await page.getByLabel('Prioridad', { exact: true }).fill(prioridad);
    await elegirEn(page, principal, 'Región', 'Biobío');
    await page.getByLabel('Monto desde', { exact: true }).fill('200.000');

    // Un nivel sin rol se rechaza junto a su campo.
    await crear.click();
    await expect(nivel(1).getByText('Elija el rol que resuelve el nivel.')).toBeVisible();

    await nivel(1).getByLabel('Nombre del nivel', { exact: true }).fill('Revisión regional');
    await elegirEn(page, nivel(1), 'Rol que lo resuelve', 'Revisor');
    await nivel(2).getByLabel('Nombre del nivel', { exact: true }).fill('Aprobación regional');
    await elegirEn(page, nivel(2), 'Rol que lo resuelve', 'Aprobador');
    await page.getByRole('button', { name: 'Agregar nivel' }).click();
    await nivel(3).getByLabel('Nombre del nivel', { exact: true }).fill('Aprobación nacional');
    await elegirEn(page, nivel(3), 'Rol que lo resuelve', 'Aprobador');
    await elegirEn(page, nivel(3), 'Alcance', 'Nacional');
    await nivel(3).getByLabel('Exige firma electrónica').check();
    await sinDesbordeHorizontal(page);
    await crear.click();
    await expect(page.getByText('Se creó el flujo de aprobación.')).toBeVisible();
    await page.waitForURL(/\/administracion\/flujos\/[0-9a-f-]{36}$/);
    const ficha = page.url();

    try {
      await expect(page.getByRole('heading', { level: 1, name: nombre })).toBeVisible();
      await expect(principal.getByText('Región del Biobío', { exact: true })).toBeVisible();
      await expect(principal.getByText('Monto desde $200.000', { exact: true })).toBeVisible();
      const niveles = page.getByRole('table', { name: `Niveles de ${nombre}` });
      await expect(niveles.getByRole('row')).toHaveCount(4);
      await expect(niveles.getByRole('row').nth(3)).toContainText('Aprobación nacional');
      await expect(niveles.getByRole('row').nth(3)).toContainText('Nacional');
      await expect(niveles.getByRole('row').nth(3)).toContainText('Sí');
      await sinDesbordeHorizontal(page);

      // Cambia el plazo del segundo nivel: rige desde que se guarda.
      const guardar = page.getByRole('button', { name: 'Guardar cambios' });
      await expect(guardar).toBeEnabled();
      await nivel(2).getByLabel('Plazo en días hábiles', { exact: true }).fill('7');
      await guardar.click();
      await expect(page.getByText('Se guardaron los cambios del flujo.')).toBeVisible();
      await expect(niveles.getByRole('row').nth(2)).toContainText('7 días hábiles');

      // La creación y el cambio quedan en el historial, el más reciente primero.
      await page
        .getByRole('navigation', { name: 'Secciones de la ficha' })
        .getByRole('link', { name: 'Historial' })
        .click();
      await page.waitForURL((url) => url.pathname.endsWith('/historial'));
      const historial = page.getByRole('table', { name: `Historial de ${nombre}` });
      await expect(historial.getByRole('row').nth(1)).toContainText(
        `Editó el flujo de aprobación «${nombre}»`,
      );
      await expect(historial.getByRole('row').nth(2)).toContainText(
        `Creó el flujo de aprobación «${nombre}»`,
      );
    } finally {
      // Lo desactiva aunque algo falle, para que su prioridad quede libre.
      await page.goto(ficha);
      await expect(page.getByRole('heading', { level: 1, name: nombre })).toBeVisible();
      await principal.getByRole('button', { name: 'Desactivar', exact: true }).click();
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Desactivar', exact: true })
        .click();
      await expect(page.getByText('Se desactivó el flujo.')).toBeVisible();
    }
    await expect(principal.getByText('Desactivado', { exact: true })).toBeVisible();
  });
});

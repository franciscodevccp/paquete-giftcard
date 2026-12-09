import { expect, test } from '@playwright/test';

import { hayBaseLocal, MOTIVO_SIN_BASE_LOCAL, prepararRendicionDePrueba } from './utilidades/datos';
import {
  elegir,
  ingresar,
  menuPrincipal,
  sinDesbordeHorizontal,
  sufijoDePrueba,
} from './utilidades/plataforma';
import { SIN_SESION } from './utilidades/sesion';

/**
 * Rendición de gastos (T4.2: E.1, E.2, E.3). La responsable de una tarjeta entregada hoy crea su
 * rendición en borrador, agrega un gasto (una fecha futura se rechaza junto al campo), lo edita, lo
 * quita con motivo y anula el borrador, y lo ve en el historial y en el listado. Los datos son propios
 * de cada corrida y cada perfil, en la base del equipo. Con `E2E_URL` se omiten.
 */

const CLAVE = 'clave-de-prueba-larga-e2e';

/** Un día de Chile como lo pide el campo de fecha, «aaaa-mm-dd», a `dias` de hoy. */
function diaDeChile(dias = 0): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(
    new Date(Date.now() + dias * 24 * 60 * 60 * 1000),
  );
}

test.describe('E.1 rendición de gastos', () => {
  test.use({ storageState: SIN_SESION });

  test('E.1 E.2 E.3 la responsable crea la rendición de su tarjeta entregada, agrega, edita y quita un gasto, y anula el borrador', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    // Recorrido largo: el listado, la nueva rendición, cuatro diálogos y el historial.
    test.slow();
    const datos = prepararRendicionDePrueba(sufijoDePrueba(informacion.project.name), CLAVE);
    const principal = page.getByRole('main');

    await ingresar(page, datos.correoDeLaResponsable, CLAVE);
    await (await menuPrincipal(page)).getByRole('link', { name: 'Rendición de gastos' }).click();
    await page.waitForURL((url) => url.pathname === '/rendiciones');
    await expect(
      principal.getByRole('heading', { level: 1, name: 'Rendición de gastos' }),
    ).toBeVisible();
    await principal.getByRole('link', { name: 'Nueva rendición' }).click();

    // «Nueva rendición» ofrece su tarjeta entregada (RN-32) y crea el borrador.
    await page.waitForURL((url) => url.pathname === '/rendiciones/nueva');
    const tarjetas = principal.getByRole('table', { name: 'Tarjetas entregadas a su cargo' });
    await expect(tarjetas).toContainText(datos.tarjeta);
    await expect(tarjetas).toContainText('$50.000');
    await sinDesbordeHorizontal(page);
    await tarjetas
      .getByRole('button', { name: `Crear rendición de la tarjeta ${datos.tarjeta}` })
      .click();
    await expect(page.getByText(/^Se creó la rendición REN-\d{4}-\d{6}\./)).toBeVisible();
    await page.waitForURL(/\/rendiciones\/[0-9a-f-]+$/);
    const titulo = principal.getByRole('heading', { level: 1 });
    await expect(titulo).toHaveText(/^REN-\d{4}-\d{6}$/);
    const folio = (await titulo.textContent()) ?? '';
    await expect(principal.getByText('Borrador', { exact: true })).toBeVisible();
    await expect(principal).toContainText(datos.tarjeta);
    await expect(principal.getByText('La rendición no tiene gastos')).toBeVisible();
    await sinDesbordeHorizontal(page);

    // «Agregar gasto»: una fecha futura se rechaza junto al campo (E.3, RN-36).
    await principal.getByRole('button', { name: 'Agregar gasto', exact: true }).click();
    const agregar = page.getByRole('dialog', { name: `Agregar un gasto a la rendición ${folio}` });
    await expect(agregar.getByRole('button', { name: 'Agregar gasto' })).toBeEnabled();
    await agregar.getByLabel('Fecha de utilización').fill(diaDeChile(1));
    await agregar.getByLabel('Descripción').fill('Colaciones para la salida al parque');
    await elegir(page, 'Categoría', 'Alimentación');
    await agregar.getByLabel('Monto').fill('18.990');
    await agregar.getByLabel('Número de documento').fill('004512');
    await sinDesbordeHorizontal(page);
    await agregar.getByRole('button', { name: 'Agregar gasto' }).click();
    await expect(agregar.getByText('La fecha de utilización no puede ser futura.')).toBeVisible();
    await agregar.getByLabel('Fecha de utilización').fill(diaDeChile());
    await agregar.getByRole('button', { name: 'Agregar gasto' }).click();
    await expect(
      page.getByText(`Se agregó el gasto de $18.990 a la rendición ${folio}.`),
    ).toBeVisible();
    await expect(agregar).toHaveCount(0);
    // Después de agregarlo se abre la página del gasto, para adjuntarle sus respaldos (T4.3).
    await page.waitForURL(/\/rendiciones\/[0-9a-f-]+\/gastos\/[0-9a-f-]+$/);
    await expect(
      principal.getByRole('heading', { level: 1, name: 'Respaldos del gasto' }),
    ).toBeVisible();
    await principal.getByRole('link', { name: `Volver a la rendición ${folio}` }).click();
    await page.waitForURL(/\/rendiciones\/[0-9a-f-]+$/);

    const gastos = principal.getByRole('table', { name: 'Gastos de la rendición' });
    await expect(gastos).toContainText('Colaciones para la salida al parque');
    await expect(gastos).toContainText('Alimentación');
    await expect(gastos).toContainText('Boleta N.º 004512');
    await expect(gastos).toContainText('Registrado');
    const resumen = principal.getByRole('region', { name: 'Resumen de la rendición' });
    await expect(resumen).toContainText('$50.000');
    await expect(resumen).toContainText('$18.990');
    await expect(resumen).toContainText('1 gasto');
    await sinDesbordeHorizontal(page);

    // «Editar» cambia el monto (RN-40).
    await gastos.getByRole('button', { name: 'Editar', exact: true }).click();
    const editar = page.getByRole('dialog', { name: 'Editar el gasto' });
    await expect(editar.getByRole('button', { name: 'Guardar cambios' })).toBeEnabled();
    await expect(editar.getByLabel('Descripción')).toHaveValue(
      'Colaciones para la salida al parque',
    );
    await editar.getByLabel('Monto').fill('12.500');
    await editar.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByText('Se guardaron los cambios del gasto.')).toBeVisible();
    await expect(editar).toHaveCount(0);
    await expect(resumen).toContainText('$12.500');

    // «Quitar» lo anula con motivo: sigue en la lista y deja de sumar (RN-40).
    await gastos.getByRole('button', { name: 'Quitar', exact: true }).click();
    const quitar = page.getByRole('dialog', { name: 'Quitar el gasto' });
    await expect(quitar.getByRole('button', { name: 'Quitar gasto' })).toBeEnabled();
    await quitar.getByLabel('Motivo').fill('Se registró en la rendición equivocada.');
    await quitar.getByRole('button', { name: 'Quitar gasto' }).click();
    await expect(
      page.getByText(`Se quitó el gasto de $12.500 de la rendición ${folio}.`),
    ).toBeVisible();
    await expect(quitar).toHaveCount(0);
    await expect(gastos).toContainText('Anulado');
    await expect(gastos).toContainText('Quitado: Se registró en la rendición equivocada.');
    await expect(resumen).toContainText('0 gastos');
    await expect(gastos.getByRole('button', { name: 'Editar', exact: true })).toHaveCount(0);

    // «Anular» el borrador: no admite más gastos.
    await principal.getByRole('button', { name: 'Anular', exact: true }).click();
    const anular = page.getByRole('dialog', { name: `Anular la rendición ${folio}` });
    await expect(anular.getByRole('button', { name: 'Anular rendición' })).toBeEnabled();
    await anular.getByLabel('Motivo').fill('La tarjeta se rendirá completa más adelante.');
    await anular.getByRole('button', { name: 'Anular rendición' }).click();
    await expect(page.getByText(`Se anuló la rendición ${folio}.`)).toBeVisible();
    await expect(anular).toHaveCount(0);
    await expect(principal.getByText('Anulada', { exact: true })).toBeVisible();
    await expect(principal.getByRole('heading', { name: 'Anulación' })).toBeVisible();
    await expect(principal.getByRole('button', { name: 'Agregar gasto' })).toHaveCount(0);
    await sinDesbordeHorizontal(page);

    // El historial muestra la rendición y sus gastos.
    await principal
      .getByRole('navigation', { name: 'Secciones de la rendición' })
      .getByRole('link', { name: 'Historial', exact: true })
      .click();
    await page.waitForURL(/\/rendiciones\/[0-9a-f-]+\/historial$/);
    const eventos = principal.getByRole('table', { name: `Historial de ${folio}` });
    await expect(eventos).toContainText(`Anuló la rendición ${folio}`);
    await expect(eventos).toContainText(`Quitó un gasto de $12.500 de la rendición ${folio}`);
    await expect(eventos).toContainText(`Creó la rendición ${folio}`);
    await sinDesbordeHorizontal(page);

    // El listado la muestra anulada, y la tarjeta admite otra rendición (RN-47).
    await page.goto(`/rendiciones?q=${folio}`);
    const filas = principal.getByRole('table', { name: 'Rendiciones' }).getByRole('row');
    await expect(filas).toHaveCount(2);
    await expect(filas.nth(1)).toContainText(datos.tarjeta);
    await expect(filas.nth(1)).toContainText(datos.nombreDeLaResponsable);
    await expect(filas.nth(1)).toContainText('Anulada');
    await sinDesbordeHorizontal(page);
    await page.goto('/rendiciones/nueva');
    await expect(
      principal.getByRole('button', { name: `Crear rendición de la tarjeta ${datos.tarjeta}` }),
    ).toBeVisible();
  });
});

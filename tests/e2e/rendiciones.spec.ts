import { expect, test } from '@playwright/test';

import {
  hayBaseLocal,
  MOTIVO_SIN_BASE_LOCAL,
  prepararGastosDeTarjetaDePrueba,
  prepararRendicionDePrueba,
} from './utilidades/datos';
import {
  elegir,
  ingresar,
  menuPrincipal,
  sinDesbordeHorizontal,
  sufijoDePrueba,
} from './utilidades/plataforma';
import { SIN_SESION } from './utilidades/sesion';

/**
 * Rendición de gastos (T4.2: E.1, E.2, E.3; T4.4: E.8; T4.5: E.7, E.9). La responsable de una
 * tarjeta entregada hoy crea su rendición en borrador, agrega un gasto (una fecha futura se rechaza
 * junto al campo), lo edita, lo quita con motivo y anula el borrador, y lo ve en el historial y en el
 * listado. En otra rendición ve el saldo disponible, un gasto mayor se rechaza, adjunta la boleta y
 * la envía a revisión como final, con su comprobante. Con una rendición anulada y otra en borrador,
 * filtra el listado por estado y ve en la ficha de la tarjeta los gastos de las dos. Los datos son
 * propios de cada corrida y cada perfil, en la base del equipo. Con `E2E_URL` se omiten.
 */

const CLAVE = 'clave-de-prueba-larga-e2e';

/** Un PDF mínimo, como boleta del gasto. */
const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
);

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

  test('E.8 la responsable ve el saldo disponible, un gasto mayor se rechaza, y envía la rendición final a revisión con su comprobante', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    // Recorrido largo: la nueva rendición, el gasto con su respaldo, el envío y el listado.
    test.slow();
    const datos = prepararRendicionDePrueba(sufijoDePrueba(informacion.project.name), CLAVE);
    const principal = page.getByRole('main');

    await ingresar(page, datos.correoDeLaResponsable, CLAVE);
    await page.goto('/rendiciones/nueva');
    await principal
      .getByRole('table', { name: 'Tarjetas entregadas a su cargo' })
      .getByRole('button', { name: `Crear rendición de la tarjeta ${datos.tarjeta}` })
      .click();
    await page.waitForURL(/\/rendiciones\/[0-9a-f-]+$/);
    const titulo = principal.getByRole('heading', { level: 1 });
    await expect(titulo).toHaveText(/^REN-\d{4}-\d{6}$/);
    const folio = (await titulo.textContent()) ?? '';

    // El resumen fijo muestra el saldo disponible (RN-38); sin gastos, no se envía (RN-43).
    const resumen = principal.getByRole('region', { name: 'Resumen de la rendición' });
    await expect(resumen).toContainText('Saldo disponible');
    await expect(resumen).toContainText('$50.000');
    await expect(
      principal.getByText(
        `La rendición ${folio} no tiene gastos: agregue al menos uno antes de enviarla.`,
      ),
    ).toBeVisible();
    await expect(principal.getByRole('button', { name: 'Enviar a revisión' })).toHaveCount(0);
    await sinDesbordeHorizontal(page);

    // «Agregar gasto» muestra el saldo y rechaza un monto mayor junto al campo (E.8, RN-37).
    await principal.getByRole('button', { name: 'Agregar gasto', exact: true }).click();
    const agregar = page.getByRole('dialog', { name: `Agregar un gasto a la rendición ${folio}` });
    await expect(agregar.getByRole('button', { name: 'Agregar gasto' })).toBeEnabled();
    await expect(agregar).toContainText('Saldo disponible de la tarjeta: $50.000');
    await agregar.getByLabel('Fecha de utilización').fill(diaDeChile());
    await agregar.getByLabel('Descripción').fill('Útiles de aseo para la residencia');
    await elegir(page, 'Categoría', 'Alimentación');
    await agregar.getByLabel('Monto').fill('50.001');
    await expect(agregar).toContainText(
      'El monto supera el saldo disponible de la tarjeta, $50.000.',
    );
    await agregar.getByRole('button', { name: 'Agregar gasto' }).click();
    await expect(agregar.getByLabel('Monto')).toHaveAttribute('aria-invalid', 'true');
    await expect(agregar).toBeVisible();
    await agregar.getByLabel('Monto').fill('41.480');
    await expect(agregar).toContainText('Con este gasto quedarían $8.520.');
    await sinDesbordeHorizontal(page);
    await agregar.getByRole('button', { name: 'Agregar gasto' }).click();
    await expect(
      page.getByText(`Se agregó el gasto de $41.480 a la rendición ${folio}.`),
    ).toBeVisible();

    // Su boleta, en la página del gasto: el envío exige un respaldo por gasto (RN-43).
    await page.waitForURL(/\/rendiciones\/[0-9a-f-]+\/gastos\/[0-9a-f-]+$/);
    const selector = page.waitForEvent('filechooser');
    await principal.getByRole('button', { name: 'Adjuntar archivo' }).click();
    await (
      await selector
    ).setFiles([{ name: 'boleta.pdf', mimeType: 'application/pdf', buffer: PDF }]);
    await principal
      .getByRole('region', { name: 'Archivos por adjuntar' })
      .getByRole('button', { name: 'Guardar respaldo' })
      .click();
    await expect(page.getByText('Se adjuntó el respaldo «boleta.pdf».')).toBeVisible();
    await principal.getByRole('link', { name: `Volver a la rendición ${folio}` }).click();
    await page.waitForURL(/\/rendiciones\/[0-9a-f-]+$/);
    await expect(resumen).toContainText('$41.480');
    await expect(resumen).toContainText('$8.520');

    // «Enviar a revisión» como final: declara el saldo no utilizado y que no habrá más gastos.
    await principal.getByRole('button', { name: 'Enviar a revisión' }).click();
    const envio = page.getByRole('dialog', { name: `Enviar a revisión la rendición ${folio}` });
    await expect(envio.getByRole('button', { name: 'Enviar a revisión' })).toBeEnabled();
    await expect(envio).toContainText('Se envían 1 gasto por $41.480.');
    await envio.getByRole('radio', { name: /^Final/ }).check();
    await expect(envio).toContainText('Saldo no utilizado que se declara: $8.520');
    await sinDesbordeHorizontal(page);
    await envio.getByRole('button', { name: 'Enviar a revisión' }).click();
    await expect(
      envio.getByText(
        'Para enviar la rendición final, declare que no habrá más gastos con esta tarjeta.',
      ),
    ).toBeVisible();
    await envio.getByLabel('Declaro que no habrá más gastos con esta tarjeta').check();
    await envio.getByRole('button', { name: 'Enviar a revisión' }).click();
    await expect(
      page.getByText(
        `Se envió a revisión la rendición ${folio}. Quedó en el nivel 1 · Revisión regional.`,
      ),
    ).toBeVisible();
    await expect(envio).toHaveCount(0);

    // Enviada: «En revisión», sin acciones, con su envío y su comprobante (RN-46, RN-48).
    await expect(principal.getByText('En revisión', { exact: true }).first()).toBeVisible();
    await expect(principal.getByRole('button', { name: 'Agregar gasto' })).toHaveCount(0);
    const enviada = principal.getByRole('region', { name: 'Envío a revisión' });
    await expect(enviada).toContainText('Final');
    await expect(enviada).toContainText('General');
    await expect(enviada).toContainText('1 · Revisión regional, de 2 niveles');
    await expect(enviada).toContainText('$41.480');
    await expect(enviada).toContainText('$8.520');
    await expect(principal.getByRole('region', { name: 'Documentos' })).toContainText(
      'Comprobante de rendición enviada',
    );
    await sinDesbordeHorizontal(page);

    // El listado muestra el total declarado, la fecha de envío y el nivel actual (E.9).
    await page.goto(`/rendiciones?q=${folio}`);
    const fila = principal.getByRole('table', { name: 'Rendiciones' }).getByRole('row').nth(1);
    await expect(fila).toContainText('En revisión');
    await expect(fila).toContainText('$41.480');
    await expect(fila).toContainText('1 · Revisión regional');
    await sinDesbordeHorizontal(page);
  });

  test('E.7 E.9 el listado filtra las rendiciones por estado, y la ficha de la tarjeta muestra los gastos de todas sus rendiciones', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    // Recorrido largo: el listado con sus filtros, la rendición, la ficha de la tarjeta y sus gastos.
    test.slow();
    const datos = prepararGastosDeTarjetaDePrueba(sufijoDePrueba(informacion.project.name), CLAVE);
    const principal = page.getByRole('main');

    await ingresar(page, datos.correoDeLaResponsable, CLAVE);
    await page.goto('/rendiciones');
    const rendiciones = principal.getByRole('table', { name: 'Rendiciones' });
    await expect(rendiciones).toContainText(datos.anulada);
    await expect(rendiciones).toContainText(datos.borrador);

    // E.9: el filtro «Estado» ofrece «Aceptada», «Observada» y «Rechazada», además de los demás.
    await page.getByLabel('Estado', { exact: true }).click();
    for (const estado of ['Borrador', 'En revisión', 'Observada', 'Aceptada', 'Rechazada']) {
      await expect(page.getByRole('option', { name: estado, exact: true })).toBeVisible();
    }
    await page.getByRole('option', { name: 'Aceptada', exact: true }).click();
    await page.waitForURL((url) => url.searchParams.get('estado') === 'ACEPTADA');
    await expect(principal.getByText('No hay rendiciones con estos filtros')).toBeVisible();
    await elegir(page, 'Estado', 'Anulada');
    await page.waitForURL((url) => url.searchParams.get('estado') === 'ANULADA');
    await expect(rendiciones).toContainText(datos.anulada);
    await expect(rendiciones).not.toContainText(datos.borrador);
    await expect(rendiciones).toContainText('Anulada');
    await elegir(page, 'Estado', 'Borrador');
    await page.waitForURL((url) => url.searchParams.get('estado') === 'BORRADOR');
    await expect(rendiciones).toContainText(datos.borrador);
    await expect(rendiciones).not.toContainText(datos.anulada);
    await sinDesbordeHorizontal(page);

    // Desde la rendición, la ficha de su tarjeta y su pestaña «Gastos» (E.7).
    await rendiciones.getByRole('link', { name: datos.borrador }).click();
    await page.waitForURL(/\/rendiciones\/[0-9a-f-]+$/);
    await principal.getByRole('link', { name: datos.tarjeta, exact: true }).click();
    await page.waitForURL((url) => url.pathname === `/tarjetas/${datos.tarjetaId}`);
    await principal
      .getByRole('navigation', { name: 'Secciones de la ficha' })
      .getByRole('link', { name: 'Gastos' })
      .click();
    await page.waitForURL((url) => url.pathname === `/tarjetas/${datos.tarjetaId}/gastos`);

    // Los gastos de las dos rendiciones, con su estado y su rendición; el anulado no suma.
    const gastos = principal.getByRole('table', { name: `Gastos de la tarjeta ${datos.tarjeta}` });
    const vigente = gastos.getByRole('row').nth(1);
    await expect(vigente).toContainText('Colaciones para la salida al parque');
    await expect(vigente).toContainText('Boleta N.º 004512');
    await expect(vigente).toContainText('$18.990');
    await expect(vigente).toContainText('Registrado');
    await expect(vigente).toContainText(datos.borrador);
    await expect(vigente).toContainText('Borrador');
    const anulado = gastos.getByRole('row').nth(2);
    await expect(anulado).toContainText('Almuerzo de la salida al museo');
    await expect(anulado).toContainText(
      'Motivo de la anulación: Se creó por error antes de la salida.',
    );
    await expect(anulado).toContainText('$12.500');
    await expect(anulado).toContainText('Anulado');
    await expect(anulado).toContainText(datos.anulada);
    await expect(anulado).toContainText('Anulada');
    await expect(gastos).toContainText('Total, sin los gastos anulados');
    await expect(gastos.getByRole('row').last()).toContainText('$18.990');
    await sinDesbordeHorizontal(page);

    // El filtro por estado del gasto, y el folio lleva a su rendición.
    await elegir(page, 'Estado', 'Anulado');
    await page.waitForURL((url) => url.searchParams.get('estado') === 'ANULADO');
    await expect(gastos).toContainText('Almuerzo de la salida al museo');
    await expect(gastos).not.toContainText('Colaciones para la salida al parque');
    await gastos.getByRole('link', { name: datos.anulada }).click();
    await page.waitForURL(/\/rendiciones\/[0-9a-f-]+$/);
    await expect(principal.getByRole('heading', { level: 1 })).toHaveText(datos.anulada);
  });
});

import { expect, test } from '@playwright/test';

import {
  asignarRolDePrueba,
  correoDePrueba,
  crearUsuarioDePrueba,
  hayBaseLocal,
  MOTIVO_SIN_BASE_LOCAL,
  prepararTraspasoDePrueba,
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
 * Asignación y entrega: el traspaso de custodia (T3.1: D.6, A.2). Lo registra una cuenta propia de
 * la prueba con el rol «Gestión nacional», sobre unidades, personas y tarjetas que crea cada corrida
 * y cada perfil en la base del equipo. Con `E2E_URL` se omite.
 */

const CLAVE = 'clave-de-prueba-larga-e2e';

test.describe('D.6 traspaso de custodia', () => {
  test.use({ storageState: SIN_SESION });

  test('D.6 A.2 traspasa tarjetas elegidas en dos páginas de la lista, abre su comprobante y la tarjeta muestra la custodia nueva y el traspaso en su trazabilidad', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    // Recorrido largo por el formulario, el comprobante, la ficha y el listado.
    test.slow();
    const sufijo = sufijoDePrueba(informacion.project.name);
    const correo = correoDePrueba('traspaso', informacion.project.name);
    crearUsuarioDePrueba(correo, CLAVE);
    asignarRolDePrueba(correo, 'Gestión nacional');
    const { origen, destino, entrega, recibe, tarjeta } = prepararTraspasoDePrueba(sufijo, CLAVE);
    const observacion = 'Tarjetas para el programa de verano de la residencia.';
    const principal = page.getByRole('main');

    // El menú lleva a los traspasos de custodia, que ofrecen registrar uno.
    await ingresar(page, correo, CLAVE);
    const menu = await menuPrincipal(page);
    await menu.getByRole('link', { name: 'Asignación y entrega' }).click();
    await page.waitForURL((url) => url.pathname === '/asignaciones/traspasos');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Traspasos de custodia' }),
    ).toBeVisible();
    await sinDesbordeHorizontal(page);
    await principal.getByRole('link', { name: 'Nuevo traspaso' }).click();
    await page.waitForURL((url) => url.pathname === '/asignaciones/traspasos/nuevo');
    await expect(page.getByRole('heading', { level: 1, name: 'Nuevo traspaso' })).toBeVisible();

    // La unidad de origen muestra sus 27 tarjetas Disponibles, de a 25 por página.
    await elegir(page, 'Unidad de origen', origen);
    const lista = page.getByRole('table', { name: 'Tarjetas disponibles' });
    await expect(lista.getByRole('row')).toHaveCount(26);
    await page.getByRole('checkbox', { name: `Elegir ${tarjeta(1)}` }).check();
    await sinDesbordeHorizontal(page);

    // En la página 2 se eligen las de la página y se quita una: lo elegido antes se conserva.
    await page.getByRole('link', { name: 'Ir a la página siguiente' }).click();
    await expect(page).toHaveURL(/pagina=2/);
    await expect(lista.getByRole('row')).toHaveCount(3);
    await page.getByRole('button', { name: 'Seleccionar las de esta página' }).click();
    const elegidas = page.getByRole('list', { name: 'Tarjetas elegidas' });
    await expect(elegidas.getByRole('listitem')).toHaveCount(3);
    await page.getByRole('button', { name: `Quitar ${tarjeta(26)}` }).click();
    await expect(elegidas.getByRole('listitem')).toHaveCount(2);
    await expect(elegidas).toContainText(tarjeta(1));
    await expect(elegidas).toContainText(tarjeta(27));
    await expect(
      principal.getByText(`2 tarjetas de ${origen}, por un monto asignado total de $100.000.`),
    ).toBeVisible();

    // Quién recibe se elige después de la unidad de destino.
    const registrar = page.getByRole('button', { name: 'Registrar traspaso' });
    await expect(registrar).toBeEnabled();
    await registrar.click();
    await expect(page.getByText('Elija la unidad de destino.')).toBeVisible();
    await elegir(page, 'Unidad de destino', destino);
    await elegir(page, 'Entrega', entrega);
    await elegir(page, 'Recibe', recibe);
    await page.getByLabel('Observación (opcional)').fill(observacion);
    await registrar.click();

    // El comprobante, con su folio, las unidades, las personas y las tarjetas con su monto.
    await page.waitForURL(/\/asignaciones\/traspasos\/[0-9a-f-]+$/);
    const encabezado = page.getByRole('heading', { level: 1 });
    await expect(encabezado).toHaveText(/^TRA-\d{4}-\d{6}$/);
    const folio = (await encabezado.textContent()) ?? '';
    await expect(page.getByText(`Se registró el traspaso ${folio} con 2 tarjetas.`)).toBeVisible();
    await expect(principal).toContainText(origen);
    await expect(principal).toContainText(destino);
    await expect(principal).toContainText(`Entrega ${sufijo}`);
    await expect(principal).toContainText(`Recibe ${sufijo}`);
    await expect(principal).toContainText(observacion);
    const traspasadas = page.getByRole('table', { name: 'Tarjetas traspasadas' });
    await expect(traspasadas.getByRole('row')).toHaveCount(4);
    await expect(traspasadas).toContainText('$100.000');
    await expect(page.getByRole('button', { name: 'Imprimir' })).toBeVisible();
    await sinDesbordeHorizontal(page);

    // La tarjeta queda en custodia de la unidad de destino, y su trazabilidad muestra el traspaso.
    await traspasadas.getByRole('link', { name: tarjeta(27) }).click();
    await page.waitForURL(/\/tarjetas\/[0-9a-f-]+$/);
    await expect(page.getByRole('heading', { level: 1, name: tarjeta(27) })).toBeVisible();
    await expect(principal.getByRole('region', { name: 'Custodia' })).toContainText(destino);
    await page
      .getByRole('navigation', { name: 'Secciones de la ficha' })
      .getByRole('link', { name: 'Trazabilidad', exact: true })
      .click();
    await page.waitForURL((url) => url.pathname.endsWith('/trazabilidad'));
    const pasos = page
      .getByRole('list', { name: `Línea de tiempo de la tarjeta ${tarjeta(27)}` })
      .locator(':scope > li');
    await expect(pasos).toHaveCount(2);
    await expect(pasos.nth(1)).toContainText('Custodia');
    await expect(pasos.nth(1)).toContainText(`La custodia pasó de ${origen} a ${destino}.`);
    await expect(pasos.nth(1)).toContainText(`Comprobante de traspaso ${folio}.`);
    await sinDesbordeHorizontal(page);

    // El listado encuentra el traspaso por su folio, y su historial muestra el registro. Se vuelve
    // por el menú: con una página recién cargada, lo escrito antes de que responda se pierde.
    await (await menuPrincipal(page)).getByRole('link', { name: 'Asignación y entrega' }).click();
    await page.waitForURL((url) => url.pathname === '/asignaciones/traspasos');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Traspasos de custodia' }),
    ).toBeVisible();
    await page.getByLabel('Buscar por folio').fill(folio.toLowerCase());
    await expect(page).toHaveURL(new RegExp(`q=${folio.toLowerCase()}`));
    const filas = page.getByRole('table', { name: 'Traspasos de custodia' }).getByRole('row');
    await expect(filas).toHaveCount(2);
    await expect(filas.nth(1)).toContainText(origen);
    await expect(filas.nth(1)).toContainText(destino);
    await expect(filas.nth(1)).toContainText('Emitido');
    await sinDesbordeHorizontal(page);
    await filas.nth(1).getByRole('link', { name: folio }).click();
    await page.waitForURL(/\/asignaciones\/traspasos\/[0-9a-f-]+$/);
    await page
      .getByRole('navigation', { name: 'Secciones del traspaso' })
      .getByRole('link', { name: 'Historial', exact: true })
      .click();
    await page.waitForURL((url) => url.pathname.endsWith('/historial'));
    await expect(
      page
        .getByRole('table', { name: `Historial de ${folio}` })
        .getByRole('row')
        .nth(1),
    ).toContainText(`Registró el traspaso de custodia ${folio}: 2 tarjetas de TO-${sufijo}`);
    await sinDesbordeHorizontal(page);
  });
});

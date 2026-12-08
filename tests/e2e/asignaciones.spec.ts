import { expect, test, type Page } from '@playwright/test';

import {
  asignarRolDePrueba,
  correoDePrueba,
  crearUsuarioDePrueba,
  hayBaseLocal,
  MOTIVO_SIN_BASE_LOCAL,
  prepararAsignacionDePrueba,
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
 * Asignación y entrega: el traspaso de custodia (T3.1: D.6, A.2) y la asignación (T3.2: D.1, D.2,
 * D.4). Los registra una cuenta propia de la prueba con el rol «Gestión nacional», sobre unidades,
 * personas y tarjetas que crea cada corrida y cada perfil en la base del equipo. Con `E2E_URL` se
 * omiten.
 */

const CLAVE = 'clave-de-prueba-larga-e2e';

/** Desde el listado de asignaciones, al que lleva el menú, la pestaña «Traspasos de custodia». */
async function irALosTraspasos(page: Page): Promise<void> {
  await page.waitForURL((url) => url.pathname === '/asignaciones');
  await page
    .getByRole('navigation', { name: 'Secciones de Asignación y entrega' })
    .getByRole('link', { name: 'Traspasos de custodia', exact: true })
    .click();
  await page.waitForURL((url) => url.pathname === '/asignaciones/traspasos');
}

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

    // El menú lleva a las asignaciones, y su pestaña, a los traspasos, que ofrecen registrar uno.
    await ingresar(page, correo, CLAVE);
    const menu = await menuPrincipal(page);
    await menu.getByRole('link', { name: 'Asignación y entrega' }).click();
    await irALosTraspasos(page);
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

    // El aviso confirma el folio. Se busca antes de que cargue el comprobante, porque se cierra solo
    // y el servidor de desarrollo puede tardar más en compilar la página la primera vez.
    const avisoDelTraspaso = page.getByText(
      /^Se registró el traspaso TRA-\d{4}-\d{6} con 2 tarjetas\.$/,
    );
    await expect(avisoDelTraspaso).toBeVisible({ timeout: 15_000 });
    const folio = /TRA-\d{4}-\d{6}/.exec((await avisoDelTraspaso.textContent()) ?? '')?.[0] ?? '';

    // El comprobante, con su folio, las unidades, las personas y las tarjetas con su monto.
    await page.waitForURL(/\/asignaciones\/traspasos\/[0-9a-f-]+$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(folio);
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
    await irALosTraspasos(page);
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

test.describe('D.1 asignación', () => {
  test.use({ storageState: SIN_SESION });

  test('D.1 D.2 D.4 asigna desde la ficha dos tarjetas a un centro de responsabilidad, con su responsable, su finalidad y el código de un beneficiario, y al anular la asignación vuelven a estar disponibles', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    // Recorrido largo por la ficha, los tres pasos del asistente, el detalle y el listado.
    test.slow();
    const sufijo = sufijoDePrueba(informacion.project.name);
    const correo = correoDePrueba('asignacion', informacion.project.name);
    crearUsuarioDePrueba(correo, CLAVE);
    asignarRolDePrueba(correo, 'Gestión nacional');
    const datos = prepararAsignacionDePrueba(sufijo, CLAVE);
    const detalle = 'Útiles escolares para el inicio del año en la residencia.';
    const principal = page.getByRole('main');

    // La ficha de una tarjeta Disponible no tiene asignación vigente y ofrece «Asignar».
    await ingresar(page, correo, CLAVE);
    await page.goto(`/tarjetas?q=${datos.tarjeta(1)}`);
    await principal.getByRole('link', { name: datos.tarjeta(1), exact: true }).click();
    await page.waitForURL(/\/tarjetas\/[0-9a-f-]+$/);
    await expect(page.getByRole('heading', { level: 1, name: datos.tarjeta(1) })).toBeVisible();
    await expect(principal.getByRole('region', { name: 'Asignación vigente' })).toContainText(
      'La tarjeta no tiene una asignación vigente.',
    );
    await principal.getByRole('link', { name: 'Asignar', exact: true }).click();

    // Paso 1: el asistente llega con la unidad de origen y la tarjeta elegidas, y se suma otra.
    await page.waitForURL((url) => url.pathname === '/asignaciones/nueva');
    await expect(page.getByRole('heading', { level: 1, name: 'Nueva asignación' })).toBeVisible();
    const elegidas = page.getByRole('list', { name: 'Tarjetas elegidas' });
    await expect(elegidas.getByRole('listitem')).toHaveCount(1);
    await expect(elegidas).toContainText(datos.tarjeta(1));
    // La tarjeta se marca una sola vez: sale de la dirección.
    await expect(page).not.toHaveURL(/tarjeta=/);
    await expect(page.getByRole('combobox', { name: 'Unidad de origen' })).toContainText(
      datos.origen,
    );
    const lista = page.getByRole('table', { name: 'Tarjetas disponibles' });
    await expect(lista.getByRole('row')).toHaveCount(4);
    await expect(page.getByRole('checkbox', { name: `Elegir ${datos.tarjeta(1)}` })).toBeChecked();
    await page.getByRole('checkbox', { name: `Elegir ${datos.tarjeta(2)}` }).check();
    await expect(elegidas.getByRole('listitem')).toHaveCount(2);
    await expect(
      principal.getByText(
        `2 tarjetas de ${datos.origen}, por un monto asignado total de $100.000.`,
      ),
    ).toBeVisible();
    await sinDesbordeHorizontal(page);
    await page.getByRole('button', { name: 'Siguiente: datos de la asignación' }).click();

    // Paso 2: el único centro de la unidad viene elegido. Con «Otro», el detalle es obligatorio, y
    // el beneficiario se identifica solo con su código interno, nunca con su nombre.
    await expect(page).toHaveURL(/paso=2/);
    await expect(
      page.getByRole('heading', { level: 2, name: 'Datos de la asignación' }),
    ).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Centro de responsabilidad' })).toContainText(
      datos.centro,
    );
    await elegir(page, 'Responsable', datos.responsable);
    await elegir(page, 'Finalidad', 'Otro');
    const siguiente = page.getByRole('button', { name: 'Siguiente: confirmación' });
    await expect(siguiente).toBeEnabled();
    await siguiente.click();
    await expect(page.getByText('Con la finalidad «Otro», escriba el detalle.')).toBeVisible();
    await page.getByLabel('Detalle de la finalidad', { exact: true }).fill(detalle);
    const beneficiario = page.getByLabel(datos.tarjeta(1), { exact: true });
    await beneficiario.fill('Juan Pérez');
    await siguiente.click();
    await expect(
      page.getByText('Escriba solo el código interno del beneficiario, como NNA-000123', {
        exact: false,
      }),
    ).toBeVisible();
    await beneficiario.fill('nna-000123');
    await sinDesbordeHorizontal(page);
    await siguiente.click();

    // Paso 3: el resumen, con el beneficiario en mayúsculas y la tarjeta que no lo tiene.
    await expect(page).toHaveURL(/paso=3/);
    await expect(page.getByRole('heading', { level: 2, name: 'Confirmación' })).toBeVisible();
    await expect(principal).toContainText(datos.centro);
    await expect(principal).toContainText(datos.responsable);
    await expect(principal).toContainText(detalle);
    const porAsignar = page.getByRole('table', { name: 'Tarjetas por asignar' }).getByRole('row');
    await expect(porAsignar).toHaveCount(4);
    await expect(porAsignar.nth(1)).toContainText(datos.tarjeta(1));
    await expect(porAsignar.nth(1)).toContainText('NNA-000123');
    await expect(porAsignar.nth(2)).toContainText(datos.tarjeta(2));
    await expect(porAsignar.nth(2)).toContainText('No corresponde');
    await expect(porAsignar.nth(3)).toContainText('$100.000');
    await sinDesbordeHorizontal(page);
    await page.getByRole('button', { name: 'Confirmar asignación' }).click();

    // El aviso confirma el folio. Se busca antes de que cargue el detalle: se cierra solo.
    const avisoDeLaAsignacion = page.getByText(
      /^Se registró la asignación ASG-\d{4}-\d{6} con 2 tarjetas\.$/,
    );
    await expect(avisoDeLaAsignacion).toBeVisible({ timeout: 15_000 });
    const folio =
      /ASG-\d{4}-\d{6}/.exec((await avisoDeLaAsignacion.textContent()) ?? '')?.[0] ?? '';

    // El detalle, con su folio, el estado «Emitida» y las tarjetas con su beneficiario y su monto.
    await page.waitForURL(/\/asignaciones\/[0-9a-f-]+$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(folio);
    await expect(principal.getByText('Emitida', { exact: true })).toBeVisible();
    await expect(principal).toContainText(datos.codigoDelCentro);
    await expect(principal).toContainText(datos.nombreDelResponsable);
    await expect(principal).toContainText(detalle);
    const asignadas = page.getByRole('table', { name: 'Tarjetas asignadas' });
    await expect(asignadas.getByRole('row')).toHaveCount(4);
    await expect(asignadas).toContainText('NNA-000123');
    await expect(asignadas).toContainText('$100.000');
    await expect(page.getByRole('button', { name: 'Imprimir' })).toBeVisible();
    await sinDesbordeHorizontal(page);

    // La tarjeta queda Asignada, con la asignación vigente en su ficha: ya no se asigna ni se
    // edita, y el monto cambia solo con «Ajustar monto».
    await asignadas.getByRole('link', { name: datos.tarjeta(1) }).click();
    await page.waitForURL(/\/tarjetas\/[0-9a-f-]+$/);
    await expect(page.getByRole('heading', { level: 1, name: datos.tarjeta(1) })).toBeVisible();
    await expect(principal.getByText('Asignada', { exact: true }).first()).toBeVisible();
    const vigente = principal.getByRole('region', { name: 'Asignación vigente' });
    await expect(vigente).toContainText(folio);
    await expect(vigente).toContainText(datos.nombreDelResponsable);
    await expect(vigente).toContainText(detalle);
    await expect(vigente).toContainText('NNA-000123');
    await expect(principal.getByRole('link', { name: 'Asignar', exact: true })).toHaveCount(0);
    await expect(principal.getByRole('link', { name: 'Editar', exact: true })).toHaveCount(0);
    await expect(principal.getByRole('button', { name: 'Ajustar monto' })).toBeVisible();
    await sinDesbordeHorizontal(page);

    // Desde la ficha se vuelve a la asignación, que se anula con un motivo del catálogo.
    await vigente.getByRole('link', { name: folio }).click();
    await page.waitForURL(/\/asignaciones\/[0-9a-f-]+$/);
    await page.getByRole('button', { name: 'Anular asignación' }).click();
    const dialogo = page.getByRole('dialog', { name: `Anular la asignación ${folio}` });
    await expect(dialogo).toBeVisible();
    await elegir(page, 'Motivo', 'Error en la asignación');
    await dialogo.getByRole('button', { name: 'Anular asignación' }).click();
    const aviso = page.getByText(
      `Se anuló la asignación ${folio}. Sus 2 tarjetas volvieron a estar disponibles.`,
    );
    await expect(aviso).toBeVisible({ timeout: 15_000 });
    await expect(dialogo).toHaveCount(0);
    await expect(principal.getByText('Anulada', { exact: true })).toBeVisible();
    await expect(principal.getByRole('region', { name: 'Anulación' })).toContainText(
      'Error en la asignación',
    );
    await expect(page.getByRole('button', { name: 'Anular asignación' })).toHaveCount(0);
    await sinDesbordeHorizontal(page);

    // El historial de la asignación muestra el registro y la anulación, la más reciente arriba.
    await page
      .getByRole('navigation', { name: 'Secciones de la asignación' })
      .getByRole('link', { name: 'Historial', exact: true })
      .click();
    await page.waitForURL((url) => url.pathname.endsWith('/historial'));
    const eventos = page.getByRole('table', { name: `Historial de ${folio}` }).getByRole('row');
    await expect(eventos).toHaveCount(3);
    await expect(eventos.nth(1)).toContainText(
      `Anuló la asignación ${folio}: 2 tarjetas volvieron a ${datos.codigoDeLaUnidad}`,
    );
    await expect(eventos.nth(2)).toContainText(
      `Registró la asignación ${folio}: 2 tarjetas al centro de responsabilidad ${datos.codigoDelCentro}, con ${datos.nombreDelResponsable} como responsable`,
    );
    await sinDesbordeHorizontal(page);

    // El listado encuentra la asignación anulada por su folio. En el teléfono, el aviso tapa el
    // botón del menú mientras está abierto.
    await expect(aviso).toBeHidden({ timeout: 10_000 });
    await (await menuPrincipal(page)).getByRole('link', { name: 'Asignación y entrega' }).click();
    await page.waitForURL((url) => url.pathname === '/asignaciones');
    await expect(page.getByRole('heading', { level: 1, name: 'Asignaciones' })).toBeVisible();
    await page.getByLabel('Buscar por folio').fill(folio.toLowerCase());
    await expect(page).toHaveURL(new RegExp(`q=${folio.toLowerCase()}`));
    const filas = page.getByRole('table', { name: 'Asignaciones' }).getByRole('row');
    await expect(filas).toHaveCount(2);
    await expect(filas.nth(1)).toContainText(datos.codigoDelCentro);
    await expect(filas.nth(1)).toContainText(datos.nombreDelResponsable);
    await expect(filas.nth(1)).toContainText('Anulada');
    await sinDesbordeHorizontal(page);
  });
});

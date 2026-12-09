import { readFileSync } from 'node:fs';

import { expect, test, type Page } from '@playwright/test';

import {
  asignarRolDePrueba,
  correoDePrueba,
  crearUsuarioDePrueba,
  hayBaseLocal,
  MOTIVO_SIN_BASE_LOCAL,
  prepararAsignacionDePrueba,
  prepararEntregaDePrueba,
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
 * Asignación y entrega: el traspaso de custodia (T3.1: D.6, A.2), la asignación (T3.2: D.1, D.2,
 * D.4) y su entrega y recepción (T3.3: D.3). Los registra una cuenta propia de la prueba con el rol
 * «Gestión nacional», sobre unidades, personas y tarjetas que crea cada corrida y cada perfil en la
 * base del equipo; la recepción la confirma la responsable, con el rol «Responsable de rendición».
 * Cada recorrido descarga el documento en PDF que la plataforma generó sola (T3.4: D.5, O.4), y la
 * asignación se verifica con su código. La cadena de custodia de la tarjeta muestra el traspaso y la
 * entrega con su comprobante (T3.5: D.6). Con `E2E_URL` se omiten.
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

/** El código de verificación del documento `titulo`, como lo muestra la sección «Documentos». */
async function codigoDelDocumento(page: Page, titulo: string): Promise<string> {
  const documento = page
    .getByRole('main')
    .getByRole('region', { name: 'Documentos', exact: true })
    .getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: titulo, exact: true }) });
  const conCodigo = /Código de verificación ([0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4})/;
  await expect(documento).toContainText(conCodigo);
  return conCodigo.exec((await documento.textContent()) ?? '')?.[1] ?? '';
}

/**
 * Descarga el documento `titulo` de la sección «Documentos» con su botón, y comprueba que sea un PDF
 * con ese nombre y que la pantalla lo confirme. Devuelve el archivo.
 */
async function descargarDocumento(page: Page, titulo: string, nombre: string): Promise<Buffer> {
  const descarga = page.waitForEvent('download');
  await page
    .getByRole('main')
    .getByRole('region', { name: 'Documentos', exact: true })
    .getByRole('button', { name: titulo, exact: true })
    .click();
  const archivo = await descarga;
  expect(archivo.suggestedFilename()).toBe(nombre);
  const contenido = readFileSync(await archivo.path());
  // Un PDF empieza con «%PDF-».
  expect(contenido.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  await expect(page.getByText(`Se descargó el ${titulo.toLowerCase()}.`)).toBeVisible();
  return contenido;
}

test.describe('D.6 traspaso de custodia', () => {
  test.use({ storageState: SIN_SESION });

  test('D.6 A.2 traspasa tarjetas elegidas en dos páginas de la lista, abre su comprobante y la tarjeta muestra la custodia nueva y el traspaso en su trazabilidad y en su cadena de custodia', async ({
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
    // O.4 El comprobante de traspaso de custodia en PDF aparece solo, con su código.
    const codigoDelComprobante = await codigoDelDocumento(
      page,
      'Comprobante de traspaso de custodia',
    );
    await descargarDocumento(
      page,
      'Comprobante de traspaso de custodia',
      `comprobante-de-traspaso-${folio}.pdf`,
    );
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

    // D.6 RN-34 La cadena de custodia muestra el registro y el traspaso: de quién a quién, cuándo y
    // con su comprobante en PDF, sin vacíos.
    await page
      .getByRole('navigation', { name: 'Secciones de la ficha' })
      .getByRole('link', { name: 'Cadena de custodia', exact: true })
      .click();
    await page.waitForURL((url) => url.pathname.endsWith('/custodia'));
    await expect(
      principal.getByText(/^Sin vacíos: cada eslabón empieza donde terminó/),
    ).toBeVisible();
    const eslabones = page
      .getByRole('list', { name: `Cadena de custodia de la tarjeta ${tarjeta(27)}` })
      .locator(':scope > li');
    await expect(eslabones).toHaveCount(2);
    await expect(eslabones.nth(0)).toContainText('1. Registro');
    await expect(eslabones.nth(0)).toContainText('DesdeProveedor ');
    await expect(eslabones.nth(0)).toContainText(`Hacia${origen}`);
    const traspasoEnLaCadena = eslabones.nth(1);
    await expect(traspasoEnLaCadena).toContainText('2. Traspaso de custodia');
    await expect(traspasoEnLaCadena).toContainText(`Desde${origen}`);
    await expect(traspasoEnLaCadena).toContainText(`Hacia${destino}`);
    await expect(traspasoEnLaCadena).toContainText(`EntregóEntrega ${sufijo}`);
    await expect(traspasoEnLaCadena).toContainText(`RecibióRecibe ${sufijo}`);
    await expect(traspasoEnLaCadena).toContainText(
      `ComprobanteComprobante de traspaso de custodia ${folio}`,
    );
    await expect(traspasoEnLaCadena).toContainText(
      `Código de verificación ${codigoDelComprobante}`,
    );
    await expect(traspasoEnLaCadena.getByRole('link', { name: folio })).toBeVisible();
    await expect(traspasoEnLaCadena.getByRole('button', { name: 'Descargar PDF' })).toBeVisible();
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
    // D.5 O.4 El comprobante de asignación aparece en el detalle sin que nadie lo pida, con su
    // código de verificación, y se descarga en PDF.
    const codigo = await codigoDelDocumento(page, 'Comprobante de asignación');
    const comprobante = await descargarDocumento(
      page,
      'Comprobante de asignación',
      `comprobante-de-asignacion-${folio}.pdf`,
    );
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

    // O.4 El QR del comprobante abre «Verificar documento» con su código, que se verifica solo: la
    // plataforma lo emitió, y la asignación se muestra con su estado actual.
    await page.goto(`/documentos/verificar?codigo=${codigo}`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Verificar documento' }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Documento auténtico' })).toBeVisible({
      timeout: 15_000,
    });
    const verificado = principal.getByRole('region', {
      name: `Comprobante de asignación ${folio}`,
    });
    await expect(verificado).toContainText(codigo);
    await expect(verificado.getByRole('link', { name: folio })).toBeVisible();
    await expect(verificado).toContainText('Anulada');
    await expect(verificado).toContainText('(estado actual)');
    // El contenido es el que se guardó al emitirlo: las tarjetas, con el beneficiario.
    const contenido = principal.getByRole('table', { name: 'Tarjetas asignadas' });
    await expect(contenido).toContainText(datos.tarjeta(1));
    await expect(contenido).toContainText('NNA-000123');
    await expect(contenido).toContainText('$100.000');
    await sinDesbordeHorizontal(page);

    // El PDF descargado es el que emitió la plataforma: su huella se calcula en el equipo.
    await page.getByLabel('PDF por comprobar').setInputFiles({
      name: `comprobante-de-asignacion-${folio}.pdf`,
      mimeType: 'application/pdf',
      buffer: comprobante,
    });
    await expect(
      page.getByText(
        `El archivo «comprobante-de-asignacion-${folio}.pdf» es el documento que emitió la plataforma.`,
      ),
    ).toBeVisible();

    // Un código que la plataforma no emitió no se encuentra.
    await page.getByLabel('Código de verificación', { exact: true }).fill('0000 0000 0000');
    await page.getByRole('button', { name: 'Verificar', exact: true }).click();
    await expect(
      page.getByText('No encontramos un documento con ese código, o no tiene acceso a él.', {
        exact: false,
      }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('heading', { level: 2, name: 'Documento auténtico' })).toHaveCount(
      0,
    );
    await sinDesbordeHorizontal(page);
  });
});

/** Hoy en Chile, como lo muestra la plataforma: dd-mm-aaaa. */
function hoyEnChile(): string {
  return new Intl.DateTimeFormat('es-CL', {
    timeZone: 'America/Santiago',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date());
}

test.describe('D.3 entrega y recepción', () => {
  test.use({ storageState: SIN_SESION });

  test('D.3 D.6 A.2 registra la entrega de una asignación a la responsable, que confirma su recepción, y las tarjetas quedan a su cargo con el plazo de rendición y la entrega en su cadena de custodia', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    // Recorrido largo con dos cuentas: el detalle, el diálogo, la ficha y el listado.
    test.slow();
    const sufijo = sufijoDePrueba(informacion.project.name);
    const correo = correoDePrueba('entrega', informacion.project.name);
    crearUsuarioDePrueba(correo, CLAVE);
    asignarRolDePrueba(correo, 'Gestión nacional');
    const datos = prepararEntregaDePrueba(sufijo, CLAVE, correo);
    asignarRolDePrueba(datos.correoDelResponsable, 'Responsable de rendición');
    const hoy = hoyEnChile();
    const principal = page.getByRole('main');

    // El listado encuentra la asignación por su folio, todavía sin entregar.
    await ingresar(page, correo, CLAVE);
    await page.goto(`/asignaciones?q=${datos.folio}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Asignaciones' })).toBeVisible();
    const filas = page.getByRole('table', { name: 'Asignaciones' }).getByRole('row');
    await expect(filas).toHaveCount(2);
    await expect(filas.nth(1)).toContainText('Sin entregar');
    await filas.nth(1).getByRole('link', { name: datos.folio }).click();

    // El detalle muestra la entrega pendiente y ofrece «Registrar entrega», no la recepción.
    await page.waitForURL(/\/asignaciones\/[0-9a-f-]+$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(datos.folio);
    await expect(principal.getByRole('region', { name: 'Entrega' })).toContainText(
      `Pendiente: las tarjetas todavía no se entregan a ${datos.nombreDelResponsable}.`,
    );
    await expect(principal.getByRole('region', { name: 'Recepción' })).toContainText(
      'Pendiente: se confirma después de la entrega.',
    );
    await expect(page.getByRole('button', { name: 'Confirmar recepción' })).toHaveCount(0);
    await sinDesbordeHorizontal(page);

    // El diálogo trae la fecha de hoy y quien recibe, y muestra hasta cuándo se rinde.
    await page.getByRole('button', { name: 'Registrar entrega' }).click();
    const dialogo = page.getByRole('dialog', {
      name: `Registrar la entrega de la asignación ${datos.folio}`,
    });
    await expect(dialogo).toBeVisible();
    await expect(dialogo).toContainText(datos.nombreDelResponsable);
    const anuncioDelPlazo = dialogo.getByText(/^Plazo de rendición: hasta el \d{2}-\d{2}-\d{4} /);
    await expect(anuncioDelPlazo).toBeVisible();
    const plazo = /\d{2}-\d{2}-\d{4}/.exec((await anuncioDelPlazo.textContent()) ?? '')?.[0] ?? '';
    await elegir(page, 'Quién entrega', datos.quienEntrega);
    await sinDesbordeHorizontal(page);
    await dialogo.getByRole('button', { name: 'Registrar entrega' }).click();
    const aviso = page.getByText(
      `Se registró la entrega de la asignación ${datos.folio}. Plazo de rendición: hasta el ${plazo}.`,
    );
    await expect(aviso).toBeVisible({ timeout: 15_000 });
    await expect(dialogo).toHaveCount(0);

    // La asignación queda «Entregada», con su entrega; la recepción la confirma solo quien recibió.
    await expect(principal.getByText('Entregada', { exact: true })).toBeVisible();
    const entrega = principal.getByRole('region', { name: 'Entrega' });
    await expect(entrega).toContainText(hoy);
    await expect(entrega).toContainText(datos.nombreDeQuienEntrega);
    await expect(entrega).toContainText(datos.nombreDelResponsable);
    await expect(entrega).toContainText(`Hasta el ${plazo}`);
    await expect(principal.getByRole('region', { name: 'Recepción' })).toContainText(
      `Pendiente: ${datos.nombreDelResponsable} todavía no confirma que recibió las tarjetas.`,
    );
    await expect(page.getByRole('button', { name: 'Registrar entrega' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Confirmar recepción' })).toHaveCount(0);
    // D.5 O.4 La entrega generó el acta, y también el comprobante de la asignación, que la
    // preparación registró sin documentos, como las asignaciones anteriores a ellos.
    await codigoDelDocumento(page, 'Comprobante de asignación');
    await codigoDelDocumento(page, 'Acta de entrega');
    await descargarDocumento(page, 'Acta de entrega', `acta-de-entrega-${datos.folio}.pdf`);
    await sinDesbordeHorizontal(page);

    // Cada tarjeta queda a cargo de la responsable, con la entrega en su asignación vigente.
    await page
      .getByRole('table', { name: 'Tarjetas asignadas' })
      .getByRole('link', { name: datos.tarjeta(1) })
      .click();
    await page.waitForURL(/\/tarjetas\/[0-9a-f-]+$/);
    await expect(page.getByRole('heading', { level: 1, name: datos.tarjeta(1) })).toBeVisible();
    const fichaDeLaTarjeta = new URL(page.url()).pathname;
    await expect(principal).toContainText(`A cargo de${datos.nombreDelResponsable}`);
    const vigente = principal.getByRole('region', { name: 'Asignación vigente' });
    await expect(vigente).toContainText(datos.folio);
    await expect(vigente).toContainText(`Hasta el ${plazo}`);
    await expect(vigente).toContainText('Pendiente de confirmar');
    await sinDesbordeHorizontal(page);

    // La responsable ingresa y encuentra la asignación entre las que están a su cargo. En el
    // teléfono, los avisos tapan la barra superior mientras están abiertos.
    await expect(aviso).toBeHidden({ timeout: 10_000 });
    await expect(page.getByText('Se descargó el acta de entrega.')).toBeHidden({
      timeout: 10_000,
    });
    await page.getByRole('banner').getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/ingresar$/);
    await ingresar(page, datos.correoDelResponsable, CLAVE);
    await (await menuPrincipal(page)).getByRole('link', { name: 'Asignación y entrega' }).click();
    await page.waitForURL((url) => url.pathname === '/asignaciones');
    await elegir(page, 'Responsable', 'A mi cargo');
    await expect(page).toHaveURL(/responsable=YO/);
    await expect(filas).toHaveCount(2);
    await expect(filas.nth(1)).toContainText(datos.folio);
    await expect(filas.nth(1)).toContainText(hoy);
    await expect(filas.nth(1)).toContainText('Entregada');
    await sinDesbordeHorizontal(page);
    await filas.nth(1).getByRole('link', { name: datos.folio }).click();

    // Confirma la recepción: la asignación queda «Recibida».
    await page.waitForURL(/\/asignaciones\/[0-9a-f-]+$/);
    await page.getByRole('button', { name: 'Confirmar recepción' }).click();
    const confirmacion = page.getByRole('alertdialog', {
      name: `Confirmar la recepción de la asignación ${datos.folio}`,
    });
    await expect(confirmacion).toBeVisible();
    await confirmacion.getByRole('button', { name: 'Confirmar recepción' }).click();
    await expect(
      page.getByText(`Se confirmó la recepción de la asignación ${datos.folio}.`),
    ).toBeVisible({ timeout: 15_000 });
    await expect(confirmacion).toHaveCount(0);
    await expect(principal.getByText('Recibida', { exact: true })).toBeVisible();
    const recepcion = principal.getByRole('region', { name: 'Recepción' });
    await expect(recepcion).toContainText(hoy);
    await expect(recepcion).toContainText(datos.nombreDelResponsable);
    await expect(page.getByRole('button', { name: 'Confirmar recepción' })).toHaveCount(0);
    await sinDesbordeHorizontal(page);

    // El historial muestra la asignación, la entrega y la recepción, la más reciente arriba.
    await page
      .getByRole('navigation', { name: 'Secciones de la asignación' })
      .getByRole('link', { name: 'Historial', exact: true })
      .click();
    await page.waitForURL((url) => url.pathname.endsWith('/historial'));
    const eventos = page
      .getByRole('table', { name: `Historial de ${datos.folio}` })
      .getByRole('row');
    await expect(eventos).toHaveCount(4);
    await expect(eventos.nth(1)).toContainText(
      `Confirmó la recepción de la asignación ${datos.folio}: 2 tarjetas`,
    );
    await expect(eventos.nth(2)).toContainText(
      `Registró la entrega de la asignación ${datos.folio}: ${datos.nombreDeQuienEntrega} entregó 2 tarjetas a ${datos.nombreDelResponsable} el ${hoy}`,
    );
    await sinDesbordeHorizontal(page);

    // D.6 RN-31 La cadena de custodia de la tarjeta muestra la entrega a la responsable, con el
    // acta y la recepción confirmada como evidencia.
    await page.goto(`${fichaDeLaTarjeta}/custodia`);
    await page.waitForURL((url) => url.pathname.endsWith('/custodia'));
    const eslabones = page
      .getByRole('list', { name: `Cadena de custodia de la tarjeta ${datos.tarjeta(1)}` })
      .locator(':scope > li');
    await expect(eslabones).toHaveCount(3);
    await expect(
      principal.getByText(/^Sin vacíos: cada eslabón empieza donde terminó/),
    ).toBeVisible();
    await expect(eslabones.nth(1)).toContainText('2. Asignación');
    await expect(eslabones.nth(1)).toContainText(
      `ComprobanteComprobante de asignación ${datos.folio}`,
    );
    const entregaEnLaCadena = eslabones.nth(2);
    await expect(entregaEnLaCadena).toContainText('3. Entrega');
    await expect(entregaEnLaCadena).toContainText(`, a cargo de ${datos.nombreDelResponsable}`);
    await expect(entregaEnLaCadena).toContainText(`Entregó${datos.nombreDeQuienEntrega}`);
    await expect(entregaEnLaCadena).toContainText(`Recibió${datos.nombreDelResponsable}`);
    await expect(entregaEnLaCadena).toContainText(`RecepciónConfirmada el ${hoy}`);
    await expect(entregaEnLaCadena).toContainText(`ComprobanteActa de entrega ${datos.folio}`);
    await expect(entregaEnLaCadena.getByRole('button', { name: 'Descargar PDF' })).toBeVisible();
    await sinDesbordeHorizontal(page);
  });
});

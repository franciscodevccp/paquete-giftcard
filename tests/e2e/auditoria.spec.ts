import { readFileSync } from 'node:fs';

import { expect, test, type Page } from '@playwright/test';

import {
  correoDePrueba,
  crearUsuarioDePrueba,
  hayBaseLocal,
  MOTIVO_SIN_BASE_LOCAL,
} from './utilidades/datos';
import { elegir, ingresar, menuPrincipal, sufijoDePrueba } from './utilidades/plataforma';
import { credencialesDePrueba, SIN_SESION } from './utilidades/sesion';

/**
 * Bitácora de auditoría y registro de accesos (T1.6: B.3, B.4, J.13). El administrador de la semilla
 * cambia una unidad y sigue su rastro en la bitácora, en el detalle del evento y en el historial de
 * la ficha; revisa el registro de accesos y exporta los dos a Excel. Las pruebas crean datos, así
 * que corren solo con la base del equipo.
 */
const BIOBIO = 'R08 · Dirección Regional del Biobío';
const CLAVE = 'clave-de-prueba-larga';

/** Descarga lo que exporta la pantalla y comprueba que sea un archivo de Excel con ese nombre. */
async function exportarAExcel(page: Page, nombre: RegExp): Promise<void> {
  const descarga = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar a Excel' }).click();
  const archivo = await descarga;
  expect(archivo.suggestedFilename()).toMatch(nombre);
  const ruta = await archivo.path();
  // Un .xlsx es un ZIP: empieza con «PK».
  expect(readFileSync(ruta).subarray(0, 2).toString('latin1')).toBe('PK');
}

test.describe('B.4 J.13 bitácora de auditoría', () => {
  test('B.4 J.13 un cambio queda en la bitácora con sus valores anteriores y nuevos, sin botones para editarlo ni borrarlo, y en el historial de la ficha', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    const credenciales = credencialesDePrueba();
    test.skip(!credenciales, 'Necesita la cuenta de prueba');
    if (!credenciales) return;
    // Recorrido largo por la unidad, su historial, el evento y la bitácora con su exportación: en
    // iPhone tarda de 17 a 24 s, y con el equipo cargado superaba el plazo de 30 s (T3.2).
    test.slow();
    const sufijo = sufijoDePrueba(informacion.project.name);
    const codigo = `RF-${sufijo}`;
    const nombre = `Residencia Familiar El Roble ${sufijo}`;
    const nombreNuevo = `Residencia Familiar El Roble Norte ${sufijo}`;
    const principal = page.getByRole('main');
    const bitacora = page.getByRole('table', { name: 'Bitácora de auditoría' });

    // Crea una unidad.
    await page.goto('/administracion/unidades/nueva');
    await expect(page.getByRole('button', { name: 'Crear unidad' })).toBeEnabled();
    await page.getByLabel('Código', { exact: true }).fill(codigo);
    await page.getByLabel('Nombre', { exact: true }).fill(nombre);
    await elegir(page, 'Unidad superior', BIOBIO);
    await page.getByRole('button', { name: 'Crear unidad' }).click();
    await expect(page.getByText('Se creó la unidad.')).toBeVisible();

    // La encuentra en la bitácora por su código, entrando desde el menú.
    const menu = await menuPrincipal(page);
    await menu.getByRole('link', { name: 'Auditoría' }).click();
    await expect(page).toHaveURL(/\/auditoria\/bitacora$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Bitácora de auditoría' }),
    ).toBeVisible();
    await expect(
      principal.getByRole('region', { name: 'Verificación de la cadena de huellas' }),
    ).toBeVisible();
    await page.getByLabel('Registro (código o identificador)').fill(codigo);
    await expect(page).toHaveURL(new RegExp(`registro=${codigo}`));
    const filaCreada = bitacora.getByRole('row').filter({ hasText: codigo });
    await expect(filaCreada).toHaveCount(1);
    await expect(filaCreada).toContainText('Unidades organizacionales');
    await expect(filaCreada).toContainText('Crear');
    await expect(filaCreada).toContainText('Correcto');

    // Un período que no incluye el evento lo deja fuera, y quitarlo lo trae de vuelta.
    await page.getByLabel('Hasta', { exact: true }).fill('2000-01-01');
    await expect(principal.getByText('No hay eventos', { exact: true })).toBeVisible();
    await page.getByLabel('Hasta', { exact: true }).fill('');
    await expect(filaCreada).toHaveCount(1);

    // El detalle muestra los valores nuevos y lleva a la ficha de la unidad.
    await filaCreada.getByRole('link').click();
    await expect(page.getByRole('heading', { level: 1, name: /^Evento N\.° \d+$/ })).toBeVisible();
    const valores = page.getByRole('table', { name: 'Valores anteriores y nuevos' });
    await expect(valores.getByRole('row').filter({ hasText: 'Nombre' })).toContainText(nombre);
    await expect(principal.getByRole('button')).toHaveCount(0);
    await principal.getByRole('link', { name: codigo }).click();
    await expect(page.getByRole('heading', { level: 1, name: nombre })).toBeVisible();

    // Cambia el nombre en la ficha y revisa su historial.
    await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeEnabled();
    await page.getByLabel('Nombre', { exact: true }).fill(nombreNuevo);
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByText('Se guardaron los cambios.')).toBeVisible();
    const secciones = page.getByRole('navigation', { name: 'Secciones de la ficha' });
    await secciones.getByRole('link', { name: 'Historial' }).click();
    await expect(page).toHaveURL(/\/administracion\/unidades\/[^/]+\/historial$/);
    await expect(secciones.getByRole('link', { name: 'Historial' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const historial = page.getByRole('table', { name: `Historial de ${nombreNuevo}` });
    await expect(historial.getByRole('row')).toHaveCount(3);
    const filaEditada = historial.getByRole('row').filter({ hasText: 'Editar' });
    await expect(filaEditada).toContainText(`Editó la unidad «${nombreNuevo}»`);
    await expect(filaEditada).toContainText('Correcto');

    // El evento de la edición tiene el valor anterior y el nuevo, y nada que lo cambie.
    await filaEditada.getByRole('link').click();
    const nombreCambiado = valores.getByRole('row').filter({ hasText: 'Nombre' });
    await expect(nombreCambiado.getByRole('cell').nth(1)).toHaveText(nombre);
    await expect(nombreCambiado.getByRole('cell').nth(2)).toHaveText(nombreNuevo);
    await expect(principal.getByRole('button')).toHaveCount(0);

    // Desde la bitácora, filtra por usuario y acción, y exporta lo que muestra.
    await principal.getByRole('link', { name: 'Bitácora de auditoría' }).click();
    await page.getByLabel('Usuario (nombre o correo)').fill(credenciales.correo);
    await elegir(page, 'Acción', 'Editar');
    await page.getByLabel('Registro (código o identificador)').fill(codigo);
    // Los filtros de texto esperan 400 ms antes de cambiar la dirección: exporta cuando están todos.
    await expect(page).toHaveURL(
      (url) =>
        url.searchParams.get('q') === credenciales.correo &&
        url.searchParams.get('accion') === 'EDITAR' &&
        url.searchParams.get('registro') === codigo,
    );
    await expect(bitacora.getByRole('row').filter({ hasText: codigo })).toHaveCount(1);
    await exportarAExcel(page, /^bitacora-\d{4}-\d{2}-\d{2}-\d{4}\.xlsx$/);

    // La exportación también queda en la bitácora.
    await page.goto(
      `/auditoria/bitacora?modulo=auditoria&accion=EXPORTAR&q=${encodeURIComponent(credenciales.correo)}`,
    );
    await bitacora
      .getByRole('row')
      .filter({ hasText: 'Exportar' })
      .first()
      .getByRole('link')
      .click();
    await expect(principal).toContainText('Exportó');
    await expect(
      valores.getByRole('row').filter({ hasText: 'Formato' }).getByRole('cell').nth(2),
    ).toHaveText('Excel');
  });

  test('B.4 una exportación pedida desde otro sitio se rechaza', async ({ page }) => {
    test.skip(!credencialesDePrueba(), 'Necesita la cuenta de prueba');
    const respuesta = await page.request.get('/api/exportaciones/bitacora', {
      headers: { 'sec-fetch-site': 'cross-site' },
    });

    expect(respuesta.status()).toBe(403);
    expect(await respuesta.text()).toContain('La exportación solo se pide desde la plataforma.');
  });
});

test.describe('B.3 registro de accesos', () => {
  test('B.3 un intento fallido y el ingreso del administrador quedan en el registro de accesos, que se exporta a Excel', async ({
    page,
    browser,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    const credenciales = credencialesDePrueba();
    test.skip(!credenciales, 'Necesita la cuenta de prueba');
    if (!credenciales) return;
    const intruso = correoDePrueba('sin-cuenta', informacion.project.name);
    const accesos = page.getByRole('table', { name: 'Registro de accesos' });

    // Alguien intenta entrar con un correo que no tiene cuenta.
    const ventana = await browser.newContext({
      baseURL: informacion.project.use.baseURL,
      extraHTTPHeaders: informacion.project.use.extraHTTPHeaders,
      locale: 'es-CL',
      timezoneId: 'America/Santiago',
      storageState: SIN_SESION,
    });
    const otra = await ventana.newPage();
    await otra.goto('/ingresar');
    await expect(otra.getByRole('button', { name: 'Ingresar' })).toBeEnabled();
    await otra.getByLabel('Correo').fill(intruso);
    await otra.getByLabel('Contraseña').fill('una-clave-cualquiera');
    await otra.getByRole('button', { name: 'Ingresar' }).click();
    await expect(
      otra.getByRole('alert').filter({ hasText: 'Correo o contraseña incorrectos.' }),
    ).toBeVisible();
    await ventana.close();

    // El administrador lo ve en el registro de accesos, al que llega desde la bitácora.
    await page.goto('/auditoria/bitacora');
    await page
      .getByRole('navigation', { name: 'Secciones de auditoría' })
      .getByRole('link', { name: 'Registro de accesos' })
      .click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Registro de accesos' }),
    ).toBeVisible();
    await page.getByLabel('Usuario (nombre o correo)').fill(intruso);
    const intento = accesos.getByRole('row').filter({ hasText: intruso });
    await expect(intento).toHaveCount(1);
    await expect(intento).toContainText('Intento fallido');
    await expect(intento).toContainText('Correo sin cuenta');
    await expect(intento).toContainText('correo o contraseña incorrectos');

    // También su propio ingreso, y exporta el registro filtrado.
    await page.getByLabel('Usuario (nombre o correo)').fill(credenciales.correo);
    await elegir(page, 'Evento', 'Ingreso');
    await expect(page).toHaveURL(
      (url) =>
        url.searchParams.get('q') === credenciales.correo &&
        url.searchParams.get('evento') === 'INGRESO_OK',
    );
    await expect(
      accesos.getByRole('row').filter({ hasText: credenciales.correo }).first(),
    ).toContainText('Ingreso');
    await exportarAExcel(page, /^accesos-\d{4}-\d{2}-\d{2}-\d{4}\.xlsx$/);
  });
});

test.describe('B.2 auditoría sin permiso', () => {
  test.use({ storageState: SIN_SESION });

  test('B.2 sin permisos de auditoría, el menú no muestra Auditoría, cada pantalla responde 403 y la exportación se rechaza', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    const correo = correoDePrueba('sin-auditoria', informacion.project.name);
    crearUsuarioDePrueba(correo, CLAVE);

    await ingresar(page, correo, CLAVE);
    const menu = await menuPrincipal(page);
    await expect(menu.getByRole('link', { name: 'Auditoría' })).toHaveCount(0);

    for (const pantalla of [
      '/auditoria',
      '/auditoria/bitacora',
      '/auditoria/bitacora/1',
      '/auditoria/accesos',
    ]) {
      const respuesta = await page.goto(pantalla);
      expect(respuesta?.status(), pantalla).toBe(403);
      await expect(page.getByText('No tiene permiso para esta acción')).toBeVisible();
    }
    for (const exportacion of ['/api/exportaciones/bitacora', '/api/exportaciones/accesos']) {
      const respuesta = await page.request.get(exportacion);
      expect(respuesta.status(), exportacion).toBe(403);
      expect(await respuesta.text(), exportacion).toContain('Código de referencia:');
    }
  });
});

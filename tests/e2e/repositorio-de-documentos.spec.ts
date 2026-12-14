import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';

import {
  asignarRolDePrueba,
  correoDePrueba,
  crearUsuarioDePrueba,
  hayBaseLocal,
  MOTIVO_SIN_BASE_LOCAL,
  prepararRepositorioDePrueba,
  prepararRespaldosDePrueba,
} from './utilidades/datos';
import {
  ingresar,
  menuPrincipal,
  sinDesbordeHorizontal,
  sufijoDePrueba,
} from './utilidades/plataforma';
import { SIN_SESION } from './utilidades/sesion';

/**
 * Repositorio de documentos (T8.1: I.5, I.6, I.7): `/documentos` y las pestañas «Documentos» de la
 * tarjeta, de la asignación y de la rendición. Una cuenta propia de la prueba, con el rol «Gestión
 * nacional», carga una foto de boleta en una tarjeta que asignó, con el comprobante de su asignación
 * ya generado (los prepara `repositorio` en cada corrida y cada perfil). La encuentra en el
 * repositorio, la ve, la descarga con la huella que muestra la plataforma y la sigue hasta su
 * tarjeta y su asignación. La responsable de una rendición en borrador (la prepara `respaldos`)
 * adjunta la boleta de un gasto y la encuentra en el repositorio por el folio de la rendición. Con
 * `E2E_URL` se omiten.
 */

const CLAVE = 'clave-de-prueba-larga-e2e';

/** Una foto de boleta de prueba. */
async function fotoDeBoleta(): Promise<number[]> {
  const foto = await sharp({
    create: { width: 60, height: 30, channels: 3, background: { r: 240, g: 240, b: 230 } },
  })
    .jpeg()
    .toBuffer();
  return Array.from(foto);
}

/**
 * Carga la foto en la tarjeta desde la página, con `fetch` y un formulario `multipart`, como lo hará
 * la pantalla de respaldos (T4.3). Devuelve el estado HTTP de la respuesta.
 */
function cargarFoto(
  page: Page,
  campos: { tarjetaId: string; tipoDocumentalId: string; nombre: string; bytes: number[] },
): Promise<number> {
  return page.evaluate(async ({ tarjetaId, tipoDocumentalId, nombre, bytes }) => {
    const formulario = new FormData();
    formulario.append('archivo', new File([new Uint8Array(bytes)], nombre, { type: 'image/jpeg' }));
    formulario.append('vinculo', 'TARJETA');
    formulario.append('vinculoId', tarjetaId);
    formulario.append('tipoDocumentalId', tipoDocumentalId);
    formulario.append('origen', 'CARGA');
    const respuesta = await fetch('/api/documentos', { method: 'POST', body: formulario });
    return respuesta.status;
  }, campos);
}

test.describe('I.5 I.6 I.7 repositorio de documentos', () => {
  test.use({ storageState: SIN_SESION });

  test('I.5 I.6 I.7 encuentra una boleta en el repositorio, la muestra, la descarga con su huella y la sigue hasta su tarjeta y su asignación', async ({
    page,
  }, testInfo) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    // Recorre cinco pantallas: con el equipo cargado, el servidor de desarrollo compila cada una.
    test.slow();
    const sufijo = sufijoDePrueba(testInfo.project.name);
    const correo = correoDePrueba('repositorio', testInfo.project.name);
    crearUsuarioDePrueba(correo, CLAVE);
    asignarRolDePrueba(correo, 'Gestión nacional');
    const datos = prepararRepositorioDePrueba(sufijo, correo);
    const nombre = `boleta repositorio ${sufijo.toLowerCase()}.jpg`;
    const comprobante = `comprobante-de-asignacion-${datos.folio}.pdf`;

    await ingresar(page, correo, CLAVE);
    expect(
      await cargarFoto(page, {
        tarjetaId: datos.tarjetaId,
        tipoDocumentalId: datos.boleta,
        nombre,
        bytes: await fotoDeBoleta(),
      }),
    ).toBe(201);

    // El repositorio está en el menú y encuentra la boleta por su nombre, sin distinguir mayúsculas.
    await (
      await menuPrincipal(page)
    )
      .getByRole('link', { name: 'Documentos', exact: true })
      .click();
    await page.waitForURL((url) => url.pathname === '/documentos');
    await expect(page.getByRole('heading', { level: 1, name: 'Documentos' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Verificar documento' })).toHaveAttribute(
      'href',
      '/documentos/verificar',
    );
    await page.getByLabel('Buscar por nombre o código de verificación').fill(nombre.toUpperCase());
    await expect(page).toHaveURL(/[?&]q=BOLETA/);
    const filas = page.getByRole('table', { name: 'Documentos' }).getByRole('row');
    await expect(filas).toHaveCount(2);
    const fila = filas.nth(1);
    await expect(fila).toContainText(nombre);
    await expect(fila).toContainText('Boleta');
    await expect(fila).toContainText('Vigente');
    await expect(fila.getByRole('link', { name: `Tarjeta ${datos.identificador}` })).toBeVisible();
    await sinDesbordeHorizontal(page);

    // «Descargar» entrega el archivo guardado, y la vista previa muestra la foto y la misma huella.
    const [descarga] = await Promise.all([
      page.waitForEvent('download'),
      fila.getByRole('button', { name: `Descargar ${nombre}` }).click(),
    ]);
    expect(descarga.suggestedFilename()).toBe(nombre);
    const huella = createHash('sha256')
      .update(await readFile(await descarga.path()))
      .digest('hex');
    await expect(page.getByText(`Se descargó «${nombre}».`)).toBeVisible();

    await fila.getByRole('button', { name: `Vista previa de ${nombre}` }).click();
    const dialogo = page.getByRole('dialog', { name: nombre });
    const foto = dialogo.getByRole('img', { name: `Vista previa de ${nombre}` });
    await expect(foto).toBeVisible();
    await expect
      .poll(() => foto.evaluate((imagen) => (imagen as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
    await expect(dialogo).toContainText(huella);
    await page.keyboard.press('Escape');
    await expect(dialogo).toBeHidden();

    // La pestaña «Documentos» de la tarjeta trae también el comprobante de su asignación, y lleva al
    // repositorio filtrado por la tarjeta.
    await fila.getByRole('link', { name: `Tarjeta ${datos.identificador}` }).click();
    await page.waitForURL((url) => url.pathname === `/tarjetas/${datos.tarjetaId}`);
    await page
      .getByRole('navigation', { name: 'Secciones de la ficha' })
      .getByRole('link', { name: 'Documentos', exact: true })
      .click();
    await page.waitForURL((url) => url.pathname === `/tarjetas/${datos.tarjetaId}/documentos`);
    const deLaTarjeta = page
      .getByRole('table', { name: `Documentos de la tarjeta ${datos.identificador}` })
      .getByRole('row');
    await expect(deLaTarjeta).toHaveCount(3);
    await expect(deLaTarjeta.nth(1)).toContainText(nombre);
    await expect(deLaTarjeta.nth(2)).toContainText(comprobante);
    await sinDesbordeHorizontal(page);

    await page.getByRole('link', { name: 'Buscar en el repositorio' }).click();
    await page.waitForURL((url) => url.searchParams.get('tarjeta') === datos.identificador);
    const delRepositorio = page.getByRole('table', { name: 'Documentos' }).getByRole('row');
    await expect(delRepositorio).toHaveCount(3);

    // La pestaña «Documentos» de la asignación trae su comprobante, con la vista previa del PDF.
    await delRepositorio
      .nth(2)
      .getByRole('link', { name: `Asignación ${datos.folio}` })
      .click();
    await page.waitForURL((url) => url.pathname === `/asignaciones/${datos.asignacionId}`);
    await page
      .getByRole('navigation', { name: 'Secciones de la asignación' })
      .getByRole('link', { name: 'Documentos', exact: true })
      .click();
    await page.waitForURL(
      (url) => url.pathname === `/asignaciones/${datos.asignacionId}/documentos`,
    );
    const deLaAsignacion = page
      .getByRole('table', { name: `Documentos de la asignación ${datos.folio}` })
      .getByRole('row');
    await expect(deLaAsignacion).toHaveCount(2);
    await expect(deLaAsignacion.nth(1)).toContainText('Comprobante');
    await deLaAsignacion
      .nth(1)
      .getByRole('button', { name: `Vista previa de ${comprobante}` })
      .click();
    const delComprobante = page.getByRole('dialog', { name: comprobante });
    await expect(
      delComprobante.locator(`iframe[title="Vista previa de ${comprobante}"]`),
    ).toBeVisible();
    await expect(
      delComprobante.getByRole('link', { name: 'Abrir en otra pestaña' }),
    ).toHaveAttribute('href', /^\/api\/documentos\/[0-9a-f-]+\?vista$/);
    await sinDesbordeHorizontal(page);
  });
  test('I.6 I.7 la boleta de un gasto se encuentra en el repositorio por el folio de su rendición, con la misma vista previa, y lleva a su gasto', async ({
    page,
  }, testInfo) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    // Recorre cuatro pantallas: con el equipo cargado, el servidor de desarrollo compila cada una.
    test.slow();
    const sufijo = sufijoDePrueba(testInfo.project.name);
    const datos = prepararRespaldosDePrueba(sufijo, CLAVE);
    const nombre = `boleta del gasto ${sufijo.toLowerCase()}.jpg`;
    const principal = page.getByRole('main');

    // La responsable adjunta la boleta en la página del gasto (T4.3).
    await ingresar(page, datos.correoDeLaResponsable, CLAVE);
    await page.goto(`/rendiciones/${datos.rendicionId}/gastos/${datos.gastoId}`);
    const selector = page.waitForEvent('filechooser');
    await principal.getByRole('button', { name: 'Adjuntar archivo' }).click();
    await (
      await selector
    ).setFiles([
      { name: nombre, mimeType: 'image/jpeg', buffer: Buffer.from(await fotoDeBoleta()) },
    ]);
    await principal
      .getByRole('region', { name: 'Archivos por adjuntar' })
      .getByRole('button', { name: 'Guardar respaldo' })
      .click();
    await expect(page.getByText(`Se adjuntó el respaldo «${nombre}».`)).toBeVisible();
    // La página vuelve a leerse con el respaldo guardado: se espera antes de seguir, para que esa
    // lectura no interrumpa la navegación siguiente.
    const respaldos = principal.getByRole('table', { name: 'Respaldos' });
    await expect(respaldos).toContainText(nombre);
    await expect(principal.getByRole('region', { name: 'Archivos por adjuntar' })).toHaveCount(0);

    // La pestaña «Documentos» de la rendición la muestra con la vista previa del repositorio.
    await page.goto(`/rendiciones/${datos.rendicionId}/documentos`);
    await page.waitForURL((url) => url.pathname === `/rendiciones/${datos.rendicionId}/documentos`);
    await respaldos.getByRole('button', { name: `Vista previa de ${nombre}` }).click();
    const dialogo = page.getByRole('dialog', { name: nombre });
    await expect(dialogo.getByRole('img', { name: `Vista previa de ${nombre}` })).toBeVisible();
    await expect(dialogo).toContainText(`Cargado por ${datos.nombreDeLaResponsable}`);
    await expect(dialogo).toContainText('Huella SHA-256');
    await expect(dialogo.getByRole('button', { name: `Descargar ${nombre}` })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialogo).toBeHidden();

    // «Buscar en el repositorio» filtra por el folio de la rendición, y el registro lleva al gasto.
    await principal.getByRole('link', { name: 'Buscar en el repositorio' }).click();
    await page.waitForURL(
      (url) => url.pathname === '/documentos' && url.searchParams.get('rendicion') === datos.folio,
    );
    await expect(page.getByLabel('Rendición (folio)')).toHaveValue(datos.folio);
    const filas = page.getByRole('table', { name: 'Documentos' }).getByRole('row');
    await expect(filas).toHaveCount(2);
    await expect(filas.nth(1)).toContainText(nombre);
    await expect(filas.nth(1)).toContainText('Boleta');
    const registro = filas
      .nth(1)
      .getByRole('link', { name: `Gasto de $18.990 de la rendición ${datos.folio}` });
    await expect(registro).toHaveAttribute(
      'href',
      `/rendiciones/${datos.rendicionId}/gastos/${datos.gastoId}`,
    );
    await sinDesbordeHorizontal(page);
    await registro.click();
    await page.waitForURL((url) => url.pathname.endsWith(`/gastos/${datos.gastoId}`));
    await expect(
      principal.getByRole('heading', { level: 1, name: 'Respaldos del gasto' }),
    ).toBeVisible();
  });
});

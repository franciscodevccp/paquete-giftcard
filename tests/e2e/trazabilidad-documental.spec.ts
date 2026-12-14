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
import { ingresar, sinDesbordeHorizontal, sufijoDePrueba } from './utilidades/plataforma';
import { SIN_SESION } from './utilidades/sesion';

/**
 * Trazabilidad documental (T8.2: I.8, RN-101, RN-104): la ficha de un documento `/documentos/[id]`,
 * con sus versiones, sus consultas y su historial. Una cuenta propia de la prueba, con el rol
 * «Gestión nacional», carga una foto de boleta en una tarjeta (la prepara `repositorio` en cada
 * corrida y cada perfil), la abre desde el repositorio, le carga una versión nueva en PDF con su
 * motivo, vuelve a la versión reemplazada, descarga la vigente y la anula. La responsable de una
 * rendición en borrador (la prepara `respaldos`) anula desde su ficha la boleta que adjuntó a un
 * gasto, y el gasto la sigue mostrando, «Anulado». Con `E2E_URL` se omiten.
 */

const CLAVE = 'clave-de-prueba-larga-e2e';
const MOTIVO_DE_LA_VERSION = 'La foto anterior quedó borrosa y no se leía el monto.';
const MOTIVO_DE_LA_ANULACION = 'Se cargó en la tarjeta equivocada por error.';
const MOTIVO_DEL_RESPALDO = 'La foto es de otra boleta de la misma salida.';
const FICHA = /^\/documentos\/[0-9a-f-]{36}$/;

/** Una foto de boleta de prueba. */
async function fotoDeBoleta(): Promise<Buffer> {
  return sharp({
    create: { width: 60, height: 30, channels: 3, background: { r: 240, g: 240, b: 230 } },
  })
    .jpeg()
    .toBuffer();
}

/** Un PDF de prueba: su cabecera y un relleno. */
function pdfDePrueba(): Buffer {
  return Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(2_000)]);
}

/** Carga la foto en la tarjeta con `POST /api/documentos`, como en el repositorio (T8.1). */
async function cargarFoto(
  page: Page,
  campos: { tarjetaId: string; tipoDocumentalId: string; nombre: string },
): Promise<number> {
  const bytes = Array.from(await fotoDeBoleta());
  return page.evaluate(
    async ({ tarjetaId, tipoDocumentalId, nombre, bytes }) => {
      const formulario = new FormData();
      formulario.append(
        'archivo',
        new File([new Uint8Array(bytes)], nombre, { type: 'image/jpeg' }),
      );
      formulario.append('vinculo', 'TARJETA');
      formulario.append('vinculoId', tarjetaId);
      formulario.append('tipoDocumentalId', tipoDocumentalId);
      formulario.append('origen', 'CARGA');
      const respuesta = await fetch('/api/documentos', { method: 'POST', body: formulario });
      return respuesta.status;
    },
    { ...campos, bytes },
  );
}

test.describe('I.8 trazabilidad documental', () => {
  test.use({ storageState: SIN_SESION });

  test('I.8 RN-101 RN-104 una boleta recibe una versión nueva desde su ficha, la anterior queda reemplazada, y la vigente se descarga y se anula con motivo', async ({
    page,
  }, testInfo) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    // Recorre cuatro pantallas: con el equipo cargado, el servidor de desarrollo compila cada una.
    test.slow();
    const sufijo = sufijoDePrueba(testInfo.project.name);
    const correo = correoDePrueba('trazabilidad', testInfo.project.name);
    crearUsuarioDePrueba(correo, CLAVE);
    asignarRolDePrueba(correo, 'Gestión nacional');
    const datos = prepararRepositorioDePrueba(sufijo, correo);
    const nombre = `boleta trazabilidad ${sufijo.toLowerCase()}.jpg`;
    const corregida = `boleta corregida ${sufijo.toLowerCase()}.pdf`;
    const principal = page.getByRole('main');

    await ingresar(page, correo, CLAVE);
    expect(
      await cargarFoto(page, {
        tarjetaId: datos.tarjetaId,
        tipoDocumentalId: datos.boleta,
        nombre,
      }),
    ).toBe(201);

    // El nombre del documento en el repositorio abre su ficha.
    await page.goto(`/documentos?tarjeta=${datos.identificador}`);
    await principal
      .getByRole('table', { name: 'Documentos' })
      .getByRole('link', { name: nombre })
      .click();
    await page.waitForURL((url) => FICHA.test(url.pathname));
    const primera = new URL(page.url()).pathname;
    await expect(principal.getByRole('heading', { level: 1, name: nombre })).toBeVisible();
    await expect(principal.getByText('Boleta · Versión 1')).toBeVisible();
    await expect(
      principal.getByRole('link', { name: `Tarjeta ${datos.identificador}` }),
    ).toBeVisible();
    const versionesDeLaPrimera = principal
      .getByRole('table', { name: `Versiones de ${nombre}` })
      .getByRole('row');
    await expect(versionesDeLaPrimera).toHaveCount(2);
    await expect(versionesDeLaPrimera.nth(1)).toContainText('Versión inicial');
    await sinDesbordeHorizontal(page);

    // «Nueva versión»: un PDF y el motivo. La ficha pasa a la versión 2.
    await principal.getByRole('button', { name: 'Nueva versión', exact: true }).click();
    const version = page.getByRole('dialog', { name: 'Nueva versión del documento' });
    await version.getByRole('button', { name: 'Cargar versión' }).click();
    await expect(version.getByText('Elija el archivo de la versión nueva.')).toBeVisible();
    await version
      .getByLabel('Archivo', { exact: true })
      .setInputFiles({ name: corregida, mimeType: 'application/pdf', buffer: pdfDePrueba() });
    await version.getByLabel('Motivo').fill(MOTIVO_DE_LA_VERSION);
    await version.getByRole('button', { name: 'Cargar versión' }).click();
    await expect(page.getByText(`Se cargó la versión 2 de «${nombre}».`)).toBeVisible();
    await page.waitForURL((url) => FICHA.test(url.pathname) && url.pathname !== primera);
    const segunda = new URL(page.url()).pathname;
    await expect(principal.getByRole('heading', { level: 1, name: corregida })).toBeVisible();
    await expect(principal.getByText('Boleta · Versión 2')).toBeVisible();
    await expect(principal.getByText(`Motivo: ${MOTIVO_DE_LA_VERSION}`)).toBeVisible();
    const versiones = principal
      .getByRole('table', { name: `Versiones de ${corregida}` })
      .getByRole('row');
    await expect(versiones).toHaveCount(3);
    await expect(versiones.nth(1)).toContainText(`${corregida} (esta versión)`);
    await expect(versiones.nth(1)).toContainText('Vigente');
    await expect(versiones.nth(1)).toContainText(MOTIVO_DE_LA_VERSION);
    await expect(versiones.nth(2)).toContainText('Reemplazado');
    await sinDesbordeHorizontal(page);

    // La versión 1 sigue disponible, reemplazada y sin cambios posibles.
    await versiones
      .nth(2)
      .getByRole('link', { name: `Abrir la versión 1: ${nombre}` })
      .click();
    await page.waitForURL((url) => url.pathname === primera);
    await expect(
      principal.getByRole('status').filter({ hasText: 'Esta es la versión 1, reemplazada.' }),
    ).toBeVisible();
    await expect(principal.getByRole('button', { name: 'Nueva versión', exact: true })).toHaveCount(
      0,
    );
    await expect(principal.getByRole('button', { name: 'Anular', exact: true })).toHaveCount(0);
    await principal.getByRole('link', { name: 'versión 2', exact: true }).click();
    await page.waitForURL((url) => url.pathname === segunda);

    // La descarga queda en «Consultas y descargas» de la versión 2 (RN-104).
    const consultas = principal.getByRole('table', {
      name: `Consultas y descargas de ${corregida}`,
    });
    await expect(principal.getByText('Sin consultas')).toBeVisible();
    const [descarga] = await Promise.all([
      page.waitForEvent('download'),
      principal.getByRole('button', { name: `Descargar ${corregida}` }).click(),
    ]);
    expect(descarga.suggestedFilename()).toBe(corregida);
    await expect(page.getByText(`Se descargó «${corregida}».`)).toBeVisible();
    await page.reload();
    await expect(consultas.getByRole('row')).toHaveCount(2);
    await expect(consultas.getByRole('row').nth(1)).toContainText('Descargar');

    // «Anular», con motivo: sigue en su ficha, «Anulado», sin cambios posibles.
    await principal.getByRole('button', { name: 'Anular', exact: true }).click();
    const anulacion = page.getByRole('dialog', { name: 'Anular el documento' });
    await anulacion.getByLabel('Motivo').fill(MOTIVO_DE_LA_ANULACION);
    await anulacion.getByRole('button', { name: 'Anular', exact: true }).click();
    await expect(page.getByText(`Se anuló «${corregida}».`)).toBeVisible();
    await expect(
      principal.getByRole('status').filter({ hasText: `Motivo: ${MOTIVO_DE_LA_ANULACION}` }),
    ).toBeVisible();
    await expect(principal.getByText('Anulado', { exact: true }).first()).toBeVisible();
    await expect(principal.getByRole('button', { name: 'Nueva versión', exact: true })).toHaveCount(
      0,
    );
    await expect(principal.getByRole('button', { name: 'Anular', exact: true })).toHaveCount(0);
    await sinDesbordeHorizontal(page);

    // El historial reúne los eventos de las dos versiones.
    await page
      .getByRole('navigation', { name: 'Secciones de la ficha' })
      .getByRole('link', { name: 'Historial', exact: true })
      .click();
    await page.waitForURL((url) => url.pathname === `${segunda}/historial`);
    // La acción de cada evento, de la más reciente a la más antigua. Se compara la celda completa:
    // «Descargar documento» contiene «cargar documento».
    const acciones = principal
      .getByRole('table', { name: `Historial de ${corregida}` })
      .getByRole('row')
      .locator('td:nth-child(3)');
    await expect(acciones).toHaveText([
      'Anular',
      'Descargar documento',
      'Nueva versión',
      'Cargar documento',
    ]);
    await sinDesbordeHorizontal(page);
  });

  test('I.8 E.4 quien rinde anula desde su ficha el respaldo de un gasto, y el gasto lo sigue mostrando anulado', async ({
    page,
  }, testInfo) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    // Recorre tres pantallas: con el equipo cargado, el servidor de desarrollo compila cada una.
    test.slow();
    const sufijo = sufijoDePrueba(testInfo.project.name);
    const datos = prepararRespaldosDePrueba(sufijo, CLAVE);
    const nombre = `boleta del gasto ${sufijo.toLowerCase()}.jpg`;
    const delGasto = `Gasto de $18.990 de la rendición ${datos.folio}`;
    const principal = page.getByRole('main');

    // La responsable adjunta la boleta en la página del gasto (T4.3).
    await ingresar(page, datos.correoDeLaResponsable, CLAVE);
    await page.goto(`/rendiciones/${datos.rendicionId}/gastos/${datos.gastoId}`);
    const selector = page.waitForEvent('filechooser');
    await principal.getByRole('button', { name: 'Adjuntar archivo' }).click();
    await (
      await selector
    ).setFiles([{ name: nombre, mimeType: 'image/jpeg', buffer: await fotoDeBoleta() }]);
    await principal
      .getByRole('region', { name: 'Archivos por adjuntar' })
      .getByRole('button', { name: 'Guardar respaldo' })
      .click();
    await expect(page.getByText(`Se adjuntó el respaldo «${nombre}».`)).toBeVisible();
    // La página vuelve a leerse con el respaldo guardado: se espera antes de seguir.
    const respaldos = principal.getByRole('table', { name: 'Respaldos' });
    await expect(respaldos).toContainText(nombre);
    await expect(principal.getByRole('region', { name: 'Archivos por adjuntar' })).toHaveCount(0);
    await expect(respaldos.getByRole('row').filter({ hasText: nombre })).toContainText('Vigente');

    // El nombre abre la ficha del respaldo, con su gasto, «Nueva versión» y «Anular».
    await respaldos.getByRole('link', { name: nombre }).click();
    await page.waitForURL((url) => FICHA.test(url.pathname));
    await expect(principal.getByRole('heading', { level: 1, name: nombre })).toBeVisible();
    await expect(principal.getByRole('link', { name: delGasto })).toBeVisible();
    await expect(
      principal.getByRole('button', { name: 'Nueva versión', exact: true }),
    ).toBeVisible();
    await principal.getByRole('button', { name: 'Anular', exact: true }).click();
    const anulacion = page.getByRole('dialog', { name: 'Anular el respaldo' });
    await expect(anulacion).toContainText('Deja de contarse entre los respaldos.');
    await anulacion.getByLabel('Motivo').fill(MOTIVO_DEL_RESPALDO);
    await anulacion.getByRole('button', { name: 'Anular', exact: true }).click();
    await expect(page.getByText(`Se anuló «${nombre}».`)).toBeVisible();
    await expect(
      principal.getByRole('status').filter({ hasText: `Motivo: ${MOTIVO_DEL_RESPALDO}` }),
    ).toBeVisible();
    await sinDesbordeHorizontal(page);

    // El gasto lo sigue mostrando, «Anulado».
    await principal.getByRole('link', { name: delGasto }).click();
    await page.waitForURL((url) => url.pathname.endsWith(`/gastos/${datos.gastoId}`));
    await expect(respaldos.getByRole('row').filter({ hasText: nombre })).toContainText('Anulado');
    await sinDesbordeHorizontal(page);
  });
});

import { devices, expect, test, type Locator, type Page } from '@playwright/test';
import { create } from 'qrcode';
import sharp from 'sharp';

import { hayBaseLocal, MOTIVO_SIN_BASE_LOCAL, prepararRespaldosDePrueba } from './utilidades/datos';
import { ingresar, sinDesbordeHorizontal, sufijoDePrueba } from './utilidades/plataforma';
import { SIN_SESION } from './utilidades/sesion';

/**
 * Respaldos de la rendición y captura con el teléfono (T4.3: E.4, E.5, E.6, O.5). La responsable de
 * una tarjeta entregada hoy tiene su rendición en borrador con un gasto; en el teléfono toma la foto
 * de la boleta con la cámara, y en el computador adjunta archivos o sigue en el teléfono con el
 * código QR. Revisa y gira cada foto antes de guardarla, y la ve después con vista previa, guardada
 * sin la ubicación. Los datos son propios de cada corrida y cada perfil, en la base del equipo. Con
 * `E2E_URL` se omiten.
 */

const CLAVE = 'clave-de-prueba-larga-e2e';
const GASTO = 'Colaciones para la salida al parque';
/** Margen blanco del código QR, en módulos (src/components/rendiciones/codigo-qr.tsx). */
const MARGEN_DEL_CODIGO = 4;

/**
 * Una foto de boleta de prueba de 40 × 20, apaisada, con la marca del teléfono y la ubicación en sus
 * metadatos, como la entrega una cámara.
 */
async function fotoDeBoleta(): Promise<Buffer> {
  return sharp({
    create: { width: 40, height: 20, channels: 3, background: { r: 240, g: 240, b: 230 } },
  })
    .jpeg()
    .withExif({
      IFD0: { Make: 'TelefonoDePrueba', Model: 'ModeloSecreto' },
      IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '36/1 49/1 37/1' },
    })
    .toBuffer();
}

/** Un PDF mínimo, que se guarda tal como llega. */
const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
);

/** Elige archivos con el botón que abre el selector del navegador o la cámara del teléfono. */
async function elegirArchivos(
  page: Page,
  boton: Locator,
  archivos: { name: string; mimeType: string; buffer: Buffer }[],
): Promise<void> {
  const selector = page.waitForEvent('filechooser');
  await boton.click();
  await (await selector).setFiles(archivos);
}

/** Elige el tipo de documento de un archivo por adjuntar. */
async function elegirTipo(page: Page, archivo: Locator, tipo: string): Promise<void> {
  await archivo.getByLabel('Tipo de documento').click();
  await page.getByRole('option', { name: tipo, exact: true }).click();
  await expect(page.getByRole('listbox')).toHaveCount(0);
}

/** Los módulos oscuros que dibuja el código QR, como «columna,fila», sin su margen. */
function modulosDelDibujo(trazos: string): string[] {
  return [...trazos.matchAll(/M(\d+) (\d+)h1v1h-1z/g)]
    .map(
      ([, columna, fila]) =>
        `${Number(columna) - MARGEN_DEL_CODIGO},${Number(fila) - MARGEN_DEL_CODIGO}`,
    )
    .sort();
}

/** Los módulos oscuros del código QR de la dirección, con el nivel de corrección de la pantalla. */
function modulosDeLaDireccion(direccion: string): string[] {
  const { modules: modulos } = create(direccion, { errorCorrectionLevel: 'M' });
  const oscuros: string[] = [];
  for (let fila = 0; fila < modulos.size; fila += 1) {
    for (let columna = 0; columna < modulos.size; columna += 1) {
      if (modulos.get(fila, columna)) oscuros.push(`${columna},${fila}`);
    }
  }
  return oscuros.sort();
}

test.describe('E.4 E.6 O.5 respaldos de la rendición', () => {
  test.use({ storageState: SIN_SESION });

  test('E.4 E.5 E.6 O.5 la responsable adjunta respaldos al gasto y a la rendición, los revisa antes de guardarlos y los ve con vista previa, sin la ubicación de la foto', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    // Recorrido largo: el gasto, la vista previa, la rendición, sus documentos y el historial.
    test.slow();
    // Los perfiles de teléfono tienen pantalla táctil: ahí se ofrece la cámara (O.5).
    const esTelefono = informacion.project.name !== 'escritorio';
    const datos = prepararRespaldosDePrueba(sufijoDePrueba(informacion.project.name), CLAVE);
    const principal = page.getByRole('main');

    await ingresar(page, datos.correoDeLaResponsable, CLAVE);
    await page.goto(`/rendiciones/${datos.rendicionId}`);
    const gastos = principal.getByRole('table', { name: 'Gastos de la rendición' });
    await expect(gastos).toContainText('Sin respaldos');
    await gastos.getByRole('link', { name: `Respaldos del gasto ${GASTO}` }).click();

    // La página del gasto, con sus datos y la carga de respaldos.
    await page.waitForURL((url) => url.pathname.endsWith(`/gastos/${datos.gastoId}`));
    await expect(
      principal.getByRole('heading', { level: 1, name: 'Respaldos del gasto' }),
    ).toBeVisible();
    await expect(principal).toContainText(`Rendición ${datos.folio}`);
    await expect(principal).toContainText(GASTO);
    await expect(principal).toContainText('$18.990');
    await expect(principal.getByText('El gasto no tiene respaldos')).toBeVisible();
    const tomarFoto = principal.getByRole('button', { name: 'Tomar foto' });
    const continuar = principal.getByRole('button', { name: 'Continuar en el teléfono' });
    const adjuntar = principal.getByRole('button', { name: 'Adjuntar archivo' });
    await expect(adjuntar).toBeEnabled();
    await sinDesbordeHorizontal(page);

    const porAdjuntar = principal.getByRole('region', { name: 'Archivos por adjuntar' });
    const boleta = porAdjuntar.getByRole('listitem', { name: 'boleta.jpg' });
    if (esTelefono) {
      // En el teléfono, «Tomar foto» abre la cámara trasera, de a una foto (O.5).
      await expect(continuar).toBeHidden();
      await elegirArchivos(page, tomarFoto, [
        { name: 'boleta.jpg', mimeType: 'image/jpeg', buffer: await fotoDeBoleta() },
      ]);
      await expect(boleta).toContainText('Cámara del teléfono');
    } else {
      // En el computador, «Adjuntar archivo» elige varios a la vez, fotos o PDF (E.5, E.6).
      await expect(tomarFoto).toBeHidden();
      await elegirArchivos(page, adjuntar, [
        { name: 'boleta.jpg', mimeType: 'image/jpeg', buffer: await fotoDeBoleta() },
        { name: 'factura.pdf', mimeType: 'application/pdf', buffer: PDF },
      ]);
      await expect(boleta).toContainText('Archivo del equipo');
      const factura = porAdjuntar.getByRole('listitem', { name: 'factura.pdf' });
      await expect(factura.getByLabel('Tipo de documento')).toHaveText('Boleta');
      await elegirTipo(page, factura, 'Factura');
      await expect(factura.getByLabel('Tipo de documento')).toHaveText('Factura');
    }
    // Antes de guardarla, la foto se revisa y se gira: la vista gira con ella.
    const vistaLocal = boleta.getByRole('img', { name: 'Foto por adjuntar: boleta.jpg' });
    await expect(vistaLocal).toBeVisible();
    await expect(boleta.getByLabel('Tipo de documento')).toHaveText('Boleta');
    await boleta.getByRole('button', { name: 'Girar boleta.jpg' }).click();
    await expect(vistaLocal).toHaveClass(/rotate-90/);
    await sinDesbordeHorizontal(page);
    await porAdjuntar
      .getByRole('button', { name: esTelefono ? 'Guardar respaldo' : 'Guardar 2 respaldos' })
      .click();
    await expect(
      page.getByText(
        esTelefono ? 'Se adjuntó el respaldo «boleta.jpg».' : 'Se adjuntaron 2 respaldos.',
      ),
    ).toBeVisible();
    await expect(porAdjuntar).toHaveCount(0);

    // Los respaldos del gasto, con su tipo, su origen y quién los cargó (E.6).
    const respaldos = principal.getByRole('table', { name: 'Respaldos' });
    await expect(respaldos).toContainText('boleta.jpg');
    await expect(respaldos).toContainText('Boleta');
    await expect(respaldos).toContainText(
      esTelefono ? 'Cámara del teléfono' : 'Archivo del equipo',
    );
    await expect(respaldos).toContainText(datos.nombreDeLaResponsable);
    if (!esTelefono) {
      await expect(respaldos).toContainText('factura.pdf');
      await expect(respaldos).toContainText('Factura');
    }

    // La vista previa, común con el repositorio (T8.1), muestra la foto guardada: girada, y sin la
    // ubicación ni los datos del teléfono, con quién la cargó y su huella.
    await respaldos.getByRole('button', { name: 'Vista previa de boleta.jpg' }).click();
    const vista = page.getByRole('dialog', { name: 'boleta.jpg' });
    const imagen = vista.getByRole('img', { name: 'Vista previa de boleta.jpg' });
    await expect(vista).toContainText(`Cargado por ${datos.nombreDeLaResponsable}`);
    await expect(vista).toContainText('Huella SHA-256');
    await expect(imagen).toBeVisible();
    await expect
      .poll(() => imagen.evaluate((elemento: HTMLImageElement) => elemento.naturalWidth))
      .toBe(20);
    expect(await imagen.evaluate((elemento: HTMLImageElement) => elemento.naturalHeight)).toBe(40);
    const direccion = await imagen.getAttribute('src');
    const respuesta = await page.request.get(direccion ?? '');
    expect(respuesta.status()).toBe(200);
    const guardada = await respuesta.body();
    const metadatos = await sharp(guardada).metadata();
    expect({ ancho: metadatos.width, alto: metadatos.height, exif: metadatos.exif }).toEqual({
      ancho: 20,
      alto: 40,
      exif: undefined,
    });
    expect(guardada.includes('TelefonoDePrueba')).toBe(false);
    await sinDesbordeHorizontal(page);
    await page.keyboard.press('Escape');
    await expect(vista).toHaveCount(0);
    if (!esTelefono) {
      // Un PDF se muestra en la página, y se puede abrir en otra pestaña.
      await respaldos.getByRole('button', { name: 'Vista previa de factura.pdf' }).click();
      const vistaDelPdf = page.getByRole('dialog', { name: 'factura.pdf' });
      await expect(
        vistaDelPdf.locator('iframe[title="Vista previa de factura.pdf"]'),
      ).toBeVisible();
      await expect(
        vistaDelPdf.getByRole('link', { name: 'Abrir en otra pestaña' }),
      ).toHaveAttribute('href', /^\/api\/documentos\/[0-9a-f-]+\?vista$/);
      await page.keyboard.press('Escape');
      await expect(vistaDelPdf).toHaveCount(0);
    }

    // La lista de gastos cuenta sus respaldos.
    await principal.getByRole('link', { name: `Volver a la rendición ${datos.folio}` }).click();
    await page.waitForURL((url) => url.pathname === `/rendiciones/${datos.rendicionId}`);
    await expect(gastos).toContainText(esTelefono ? '1 respaldo' : '2 respaldos');

    // «Documentos»: el expediente de la rendición, con los respaldos de sus gastos y los generales.
    await principal
      .getByRole('navigation', { name: 'Secciones de la rendición' })
      .getByRole('link', { name: 'Documentos', exact: true })
      .click();
    await page.waitForURL((url) => url.pathname === `/rendiciones/${datos.rendicionId}/documentos`);
    await expect(respaldos).toContainText('boleta.jpg');
    // Cada respaldo dice de qué es: el gasto, con su enlace, o la rendición.
    await expect(respaldos.getByRole('link', { name: GASTO }).first()).toHaveAttribute(
      'href',
      `/rendiciones/${datos.rendicionId}/gastos/${datos.gastoId}`,
    );
    await expect(respaldos).toContainText('Gasto de $18.990');
    await elegirArchivos(page, adjuntar, [
      { name: 'resumen de compras.pdf', mimeType: 'application/pdf', buffer: PDF },
    ]);
    const resumen = porAdjuntar.getByRole('listitem', { name: 'resumen de compras.pdf' });
    // El respaldo general nace como «Otro antecedente»: se puede cambiar.
    await expect(resumen.getByLabel('Tipo de documento')).toHaveText('Otro antecedente');
    await porAdjuntar.getByRole('button', { name: 'Guardar respaldo' }).click();
    await expect(page.getByText('Se adjuntó el respaldo «resumen de compras.pdf».')).toBeVisible();
    await expect(respaldos).toContainText('resumen de compras.pdf');
    await expect(respaldos).toContainText('La rendición');
    await expect(respaldos).toContainText('Otro antecedente');
    await sinDesbordeHorizontal(page);

    // El historial de la rendición muestra la carga y la vista previa de sus respaldos.
    await principal
      .getByRole('navigation', { name: 'Secciones de la rendición' })
      .getByRole('link', { name: 'Historial', exact: true })
      .click();
    await page.waitForURL((url) => url.pathname === `/rendiciones/${datos.rendicionId}/historial`);
    const eventos = principal.getByRole('table', { name: `Historial de ${datos.folio}` });
    await expect(eventos).toContainText(
      `Cargó el respaldo «resumen de compras.pdf» (Otro antecedente) en la rendición ${datos.folio}`,
    );
    await expect(eventos).toContainText(
      `Vio el respaldo «boleta.jpg» de un gasto de la rendición ${datos.folio}`,
    );
    await expect(eventos).toContainText(
      `Cargó el respaldo «boleta.jpg» (Boleta) del gasto de $18.990 de la rendición ${datos.folio}`,
    );
  });

  test('O.5 «Continuar en el teléfono» muestra el código QR del gasto, que se abre en el teléfono después de ingresar, y la foto tomada ahí aparece en el computador', async ({
    page,
    browser,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    test.skip(
      informacion.project.name !== 'escritorio',
      'El código QR se ofrece en el computador, y esta prueba abre su propio teléfono',
    );
    test.slow();
    const datos = prepararRespaldosDePrueba(sufijoDePrueba(informacion.project.name), CLAVE);
    const principal = page.getByRole('main');
    const delGasto = `/rendiciones/${datos.rendicionId}/gastos/${datos.gastoId}`;

    await ingresar(page, datos.correoDeLaResponsable, CLAVE);
    await page.goto(delGasto);
    await expect(
      principal.getByRole('heading', { level: 1, name: 'Respaldos del gasto' }),
    ).toBeVisible();
    await principal.getByRole('button', { name: 'Continuar en el teléfono' }).click();
    const dialogo = page.getByRole('dialog', { name: 'Continuar en el teléfono' });
    const codigo = dialogo.getByRole('img', {
      name: 'Código QR para abrir este gasto en el teléfono',
    });
    await expect(codigo).toBeVisible();
    await sinDesbordeHorizontal(page);

    // El código lleva la dirección de este mismo gasto: sus módulos son los del código de esa
    // dirección, que se muestra también escrita (O.5, criterio 3).
    const direccion = new URL(delGasto, informacion.project.use.baseURL).toString();
    await expect(dialogo.getByText(direccion, { exact: true })).toBeVisible();
    const trazos = (await codigo.locator('path').getAttribute('d')) ?? '';
    expect(modulosDelDibujo(trazos)).toEqual(modulosDeLaDireccion(direccion));

    // El teléfono abre la dirección sin sesión: ingresa y llega al gasto, y toma la foto ahí.
    const telefono = await browser.newContext({
      ...devices['Pixel 7'],
      locale: 'es-CL',
      timezoneId: 'America/Santiago',
      extraHTTPHeaders: informacion.project.use.extraHTTPHeaders,
    });
    try {
      const enElTelefono = await telefono.newPage();
      await enElTelefono.goto(direccion);
      await enElTelefono.waitForURL((url) => url.pathname === '/ingresar');
      const ingreso = enElTelefono.getByRole('button', { name: 'Ingresar' });
      await expect(ingreso).toBeEnabled({ timeout: 30_000 });
      await enElTelefono.getByLabel('Correo').fill(datos.correoDeLaResponsable);
      await enElTelefono.getByLabel('Contraseña').fill(CLAVE);
      await ingreso.click();
      await enElTelefono.waitForURL((url) => url.pathname === delGasto, { timeout: 30_000 });
      const principalDelTelefono = enElTelefono.getByRole('main');
      await expect(
        principalDelTelefono.getByRole('heading', { level: 1, name: 'Respaldos del gasto' }),
      ).toBeVisible();
      await expect(principalDelTelefono).toContainText(`Rendición ${datos.folio}`);
      await expect(
        principalDelTelefono.getByRole('button', { name: 'Continuar en el teléfono' }),
      ).toBeHidden();
      const camara = enElTelefono.waitForEvent('filechooser');
      await principalDelTelefono.getByRole('button', { name: 'Tomar foto' }).click();
      const eleccion = await camara;
      // La cámara toma una foto por vez.
      expect(eleccion.isMultiple()).toBe(false);
      await eleccion.setFiles({
        name: 'foto del teléfono.jpg',
        mimeType: 'image/jpeg',
        buffer: await fotoDeBoleta(),
      });
      await principalDelTelefono.getByRole('button', { name: 'Guardar respaldo' }).click();
      await expect(
        enElTelefono.getByText('Se adjuntó el respaldo «foto del teléfono.jpg».'),
      ).toBeVisible();
    } finally {
      await telefono.close();
    }

    // De vuelta en el computador, «Listo» muestra lo que se adjuntó desde el teléfono.
    await dialogo.getByRole('button', { name: 'Listo' }).click();
    await expect(dialogo).toHaveCount(0);
    const respaldos = principal.getByRole('table', { name: 'Respaldos' });
    await expect(respaldos).toContainText('foto del teléfono.jpg');
    await expect(respaldos).toContainText('Cámara del teléfono');
  });
});

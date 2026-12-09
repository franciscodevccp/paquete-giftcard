import { readFileSync } from 'node:fs';

import { expect, test, type Locator, type Page } from '@playwright/test';
import sharp from 'sharp';

import {
  hayBaseLocal,
  MOTIVO_SIN_BASE_LOCAL,
  prepararSoporteDePrueba,
  prepararTicketDemo,
  registrarTicketDePrueba,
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
 * Soporte (T10.1: K.2 a K.7, K.9): quien registra una incidencia, con sus adjuntos, la sigue en
 * «Mis tickets», y soporte la atiende en «Gestión de tickets»: la toma, la reclasifica, la responde,
 * la resuelve y la cierra.
 * Las personas son propias de cada corrida y cada perfil, en la base del equipo; el caso C-15
 * (`TKT-DEMO-0001`) lo comparten todas. Con `E2E_URL` se omiten.
 */

const CLAVE = 'clave-de-prueba-larga-e2e';

/** Un PDF mínimo, que se guarda tal como llega. */
const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
);

/** Una captura de pantalla de prueba: una imagen PNG de 30 × 16. */
function captura(): Promise<Buffer> {
  return sharp({
    create: { width: 30, height: 16, channels: 3, background: { r: 250, g: 250, b: 250 } },
  })
    .png()
    .toBuffer();
}

/** Elige archivos con el botón que abre el selector del navegador. */
async function elegirArchivos(
  page: Page,
  boton: Locator,
  archivos: { name: string; mimeType: string; buffer: Buffer }[],
): Promise<void> {
  const selector = page.waitForEvent('filechooser');
  await boton.click();
  await (await selector).setFiles(archivos);
}

/** «Soporte» desde el menú principal. */
async function irASoporte(page: Page): Promise<void> {
  await (await menuPrincipal(page)).getByRole('link', { name: 'Soporte', exact: true }).click();
  await page.waitForURL((url) => url.pathname === '/soporte');
}

/** Cierra la sesión cuando los avisos ya no tapan la barra superior del teléfono. */
async function cerrarSesion(page: Page): Promise<void> {
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 15_000 });
  await page.getByRole('banner').getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/ingresar$/);
}

test.describe('K.4 registro y seguimiento de incidencias', () => {
  test.use({ storageState: SIN_SESION });

  test('K.2 K.3 K.4 K.9 registra una incidencia con su nivel y su categoría, y la sigue en «Mis tickets», con el correo y el horario de la mesa de ayuda', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    const sufijo = sufijoDePrueba(informacion.project.name);
    const datos = prepararSoporteDePrueba(sufijo, CLAVE);
    const titulo = `No baja el comprobante ${sufijo}`;
    const principal = page.getByRole('main');

    await ingresar(page, datos.correoDeQuienRegistra, CLAVE);
    await irASoporte(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Soporte' })).toBeVisible();
    const mesa = principal.getByRole('region', { name: 'Mesa de ayuda' });
    await expect(mesa).toContainText('soporte@ejemplo.cl');
    await expect(mesa).toContainText('Lunes a viernes, de 09:00 a 18:00 (hora de Chile)');
    await expect(principal.getByText('Todavía no registra tickets')).toBeVisible();
    // Quien no es de soporte no ve la gestión de tickets.
    await expect(page.getByRole('link', { name: 'Gestión de tickets' })).toHaveCount(0);
    await sinDesbordeHorizontal(page);

    // El formulario muestra la definición de cada nivel y marca los datos que faltan.
    await principal.getByRole('link', { name: 'Registrar incidencia' }).click();
    await page.waitForURL((url) => url.pathname === '/soporte/nuevo');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Registrar incidencia' }),
    ).toBeVisible();
    await expect(
      principal.getByText(
        'La plataforma no está disponible, o una función esencial no se puede usar y no hay otra forma de hacer el trabajo.',
      ),
    ).toBeVisible();
    const registrar = principal.getByRole('button', { name: 'Registrar incidencia' });
    await expect(registrar).toBeEnabled();
    await registrar.click();
    await expect(principal.getByText('Elija el nivel del incidente.')).toBeVisible();
    await expect(principal.getByText('Elija la categoría.')).toBeVisible();
    await sinDesbordeHorizontal(page);

    await page.getByLabel('Título').fill(titulo);
    await page
      .getByLabel('Descripción')
      .fill('Al pulsar «Descargar» en la asignación aparece un error y no baja el PDF.');
    await principal.getByRole('radio', { name: /^Medio/ }).check();
    await elegir(page, 'Categoría', 'Error de la plataforma');

    // K.4 Adjuntos: el navegador revisa cada archivo al elegirlo, y el que no corresponde se quita.
    const nombreDeLaCaptura = `captura-${sufijo}.png`;
    await elegirArchivos(page, principal.getByRole('button', { name: 'Elegir archivos' }), [
      { name: nombreDeLaCaptura, mimeType: 'image/png', buffer: await captura() },
      { name: 'notas.txt', mimeType: 'text/plain', buffer: Buffer.from('Notas de prueba') },
    ]);
    const porAdjuntar = principal.getByRole('list', { name: 'Archivos por adjuntar' });
    await expect(porAdjuntar.getByRole('listitem')).toHaveCount(2);
    await expect(porAdjuntar.getByRole('listitem', { name: 'notas.txt' })).toContainText(
      'El archivo debe ser una imagen JPEG, PNG o WebP, o un PDF. Este archivo no se adjuntará.',
    );
    await sinDesbordeHorizontal(page);
    await porAdjuntar.getByRole('button', { name: 'Quitar notas.txt' }).click();
    await expect(porAdjuntar.getByRole('listitem')).toHaveCount(1);

    await registrar.click();
    const aviso = page.getByText(/^Se registró el ticket TKT-\d{4}-\d{6,} con 1 adjunto\.$/);
    await expect(aviso).toBeVisible({ timeout: 15_000 });
    const folio = /TKT-\d{4}-\d{6,}/.exec((await aviso.textContent()) ?? '')?.[0] ?? '';

    // El detalle: «Abierto», de nivel Medio, sin responsable y con su registro en el historial.
    await page.waitForURL(/\/soporte\/[0-9a-f-]+$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(titulo);
    await expect(principal.getByText(`Ticket ${folio}`)).toBeVisible();
    await expect(principal.getByText('Abierto', { exact: true })).toBeVisible();
    await expect(principal.getByText('Nivel Medio', { exact: true })).toBeVisible();
    const ficha = principal.getByRole('region', { name: 'Datos del ticket' });
    await expect(ficha).toContainText('Error de la plataforma');
    await expect(ficha).toContainText(datos.nombreDeQuienRegistra);
    await expect(ficha).toContainText(datos.unidad);
    await expect(ficha).toContainText('Sin asignar');
    await expect(
      principal.getByRole('region', { name: 'Historial de atención y cierre' }),
    ).toContainText('Registro del ticket');
    await expect(page.getByRole('button', { name: 'Agregar comentario' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Responder', exact: true })).toHaveCount(0);
    await sinDesbordeHorizontal(page);

    // K.4 «Adjuntos»: la captura, con su vista previa y su descarga, y otro archivo desde el detalle.
    const adjuntos = principal.getByRole('region', { name: 'Adjuntos' });
    const deLaCaptura = adjuntos.getByRole('listitem', { name: nombreDeLaCaptura });
    await expect(deLaCaptura).toContainText('PNG');
    await expect(deLaCaptura).toContainText(datos.nombreDeQuienRegistra);
    await deLaCaptura.getByRole('button', { name: `Vista previa de ${nombreDeLaCaptura}` }).click();
    const vista = page.getByRole('dialog', { name: nombreDeLaCaptura });
    const imagen = vista.getByRole('img', { name: `Adjunto ${nombreDeLaCaptura}` });
    await expect(imagen).toBeVisible();
    await expect
      .poll(() => imagen.evaluate((elemento: HTMLImageElement) => elemento.naturalWidth))
      .toBe(30);
    await page.keyboard.press('Escape');
    await expect(vista).toHaveCount(0);
    const descarga = page.waitForEvent('download');
    await deLaCaptura.getByRole('button', { name: 'Descargar' }).click();
    const archivo = await descarga;
    expect(archivo.suggestedFilename()).toBe(nombreDeLaCaptura);
    // Un PNG empieza con el byte 0x89 y «PNG».
    expect(
      readFileSync(await archivo.path())
        .subarray(1, 4)
        .toString('latin1'),
    ).toBe('PNG');
    await expect(page.getByText(`Se descargó el adjunto «${nombreDeLaCaptura}».`)).toBeVisible();

    await elegirArchivos(page, adjuntos.getByRole('button', { name: 'Adjuntar archivos' }), [
      { name: 'detalle-del-error.pdf', mimeType: 'application/pdf', buffer: PDF },
    ]);
    await expect(page.getByText('Se adjuntó 1 archivo.')).toBeVisible({ timeout: 15_000 });
    await expect(adjuntos.getByRole('listitem')).toHaveCount(2);
    await expect(adjuntos.getByRole('listitem', { name: 'detalle-del-error.pdf' })).toContainText(
      'PDF',
    );
    await sinDesbordeHorizontal(page);

    // «Mis tickets» lo muestra con su estado, su nivel y su responsable.
    await principal.getByRole('link', { name: 'Volver a Mis tickets' }).click();
    await page.waitForURL((url) => url.pathname === '/soporte');
    const filas = page.getByRole('table', { name: 'Mis tickets' }).getByRole('row');
    await expect(filas).toHaveCount(2);
    await expect(filas.nth(1)).toContainText(folio);
    await expect(filas.nth(1)).toContainText(titulo);
    await expect(filas.nth(1)).toContainText('Medio');
    await expect(filas.nth(1)).toContainText('Abierto');
    await expect(filas.nth(1)).toContainText('Sin asignar');
    await sinDesbordeHorizontal(page);
  });
});

test.describe('K.5 a K.7 atención de los tickets', () => {
  test.use({ storageState: SIN_SESION });

  test('K.5 K.6 K.7 K.9 soporte toma el ticket, lo reclasifica y lo responde; quien lo registró comenta, y soporte lo resuelve y lo cierra', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    // Recorrido largo con dos cuentas que se turnan.
    test.slow();
    const sufijo = sufijoDePrueba(informacion.project.name);
    const datos = prepararSoporteDePrueba(sufijo, CLAVE);
    const titulo = `Falla de prueba ${sufijo}`;
    const folio = registrarTicketDePrueba(datos.correoDeQuienRegistra, titulo);
    prepararTicketDemo();
    const principal = page.getByRole('main');
    const historial = principal.getByRole('region', { name: 'Historial de atención y cierre' });
    const filas = page.getByRole('table', { name: 'Gestión de tickets' }).getByRole('row');

    // Soporte ve la gestión de tickets, con el caso C-15 en atención.
    await ingresar(page, datos.correoDeSoporte, CLAVE);
    await irASoporte(page);
    await page
      .getByRole('navigation', { name: 'Secciones de Soporte' })
      .getByRole('link', { name: 'Gestión de tickets', exact: true })
      .click();
    await page.waitForURL((url) => url.pathname === '/soporte/gestion');
    await page.goto('/soporte/gestion?q=TKT-DEMO-0001');
    await expect(filas).toHaveCount(2);
    await expect(filas.nth(1)).toContainText('En atención');
    await expect(filas.nth(1)).toContainText('Alto');
    await expect(filas.nth(1)).toContainText('Soporte del caso C-15');
    await filas.nth(1).getByRole('link', { name: 'TKT-DEMO-0001' }).click();
    await page.waitForURL(/\/soporte\/[0-9a-f-]+$/);
    await expect(historial).toContainText('Asignación del responsable');
    await expect(historial).toContainText('Respuesta de soporte');

    // El ticket de la corrida, sin responsable todavía.
    await page.goto(`/soporte/gestion?q=${folio}`);
    await expect(filas).toHaveCount(2);
    await expect(filas.nth(1)).toContainText('Sin asignar');
    await expect(filas.nth(1)).toContainText(datos.nombreDeQuienRegistra);
    await sinDesbordeHorizontal(page);
    await filas.nth(1).getByRole('link', { name: folio }).click();
    await page.waitForURL(/\/soporte\/[0-9a-f-]+$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(titulo);

    // K.6 La toma: queda a su cargo y pasa a «En atención».
    await page.getByRole('button', { name: 'Asignar responsable' }).click();
    const asignar = page.getByRole('dialog', {
      name: `Asignar el responsable del ticket ${folio}`,
    });
    await expect(asignar).toBeVisible();
    await elegir(page, 'Responsable', datos.nombreDeSoporte);
    await asignar.getByRole('button', { name: 'Asignar', exact: true }).click();
    await expect(page.getByText(`Se asignó el responsable del ticket ${folio}.`)).toBeVisible({
      timeout: 15_000,
    });
    await expect(asignar).toHaveCount(0);
    await expect(principal.getByText('En atención', { exact: true })).toBeVisible();
    await expect(principal.getByRole('region', { name: 'Datos del ticket' })).toContainText(
      datos.nombreDeSoporte,
    );

    // K.9 La reclasificación, con motivo.
    await page.getByRole('button', { name: 'Reclasificar', exact: true }).click();
    const reclasificar = page.getByRole('dialog', { name: `Reclasificar el ticket ${folio}` });
    await expect(reclasificar).toBeVisible();
    await elegir(page, 'Nivel nuevo', 'Alto');
    await reclasificar.getByLabel('Motivo').fill('Afecta a toda la residencia desde la mañana.');
    await reclasificar.getByRole('button', { name: 'Reclasificar', exact: true }).click();
    await expect(page.getByText(`Se reclasificó el ticket ${folio}.`)).toBeVisible({
      timeout: 15_000,
    });
    await expect(reclasificar).toHaveCount(0);
    await expect(principal.getByText('Nivel Alto', { exact: true })).toBeVisible();
    await expect(historial).toContainText('Nivel: Medio → Alto');

    // K.5 La respuesta pide un dato a quien lo registró.
    await page.getByRole('button', { name: 'Responder', exact: true }).click();
    const responder = page.getByRole('dialog', { name: `Responder el ticket ${folio}` });
    await expect(responder).toBeVisible();
    await responder.getByLabel('Respuesta').fill('¿En qué pantalla ocurre? Indique la hora.');
    await elegir(page, 'Estado del ticket', 'En espera del usuario');
    await responder.getByRole('button', { name: 'Responder', exact: true }).click();
    await expect(page.getByText(`Se registró la respuesta al ticket ${folio}.`)).toBeVisible({
      timeout: 15_000,
    });
    await expect(responder).toHaveCount(0);
    await expect(principal.getByText('En espera del usuario', { exact: true })).toBeVisible();
    await expect(historial).toContainText('¿En qué pantalla ocurre? Indique la hora.');
    await sinDesbordeHorizontal(page);

    // Quien lo registró lo encuentra esperándolo y comenta: vuelve a «En atención».
    await cerrarSesion(page);
    await ingresar(page, datos.correoDeQuienRegistra, CLAVE);
    await irASoporte(page);
    const misFilas = page.getByRole('table', { name: 'Mis tickets' }).getByRole('row');
    await expect(misFilas.filter({ hasText: folio })).toContainText('En espera del usuario');
    await misFilas.filter({ hasText: folio }).getByRole('link', { name: folio }).click();
    await page.waitForURL(/\/soporte\/[0-9a-f-]+$/);
    await page.getByRole('button', { name: 'Agregar comentario' }).click();
    const comentar = page.getByRole('dialog', { name: `Agregar un comentario al ticket ${folio}` });
    await expect(comentar).toBeVisible();
    await comentar.getByLabel('Comentario').fill('Ocurre en Asignaciones, cerca de las 10:00.');
    await comentar.getByRole('button', { name: 'Agregar comentario' }).click();
    await expect(page.getByText(`Se agregó su comentario al ticket ${folio}.`)).toBeVisible({
      timeout: 15_000,
    });
    await expect(comentar).toHaveCount(0);
    await expect(principal.getByText('En atención', { exact: true })).toBeVisible();
    await expect(historial).toContainText('Ocurre en Asignaciones, cerca de las 10:00.');
    await sinDesbordeHorizontal(page);

    // K.7 Soporte lo resuelve y lo cierra.
    await cerrarSesion(page);
    await ingresar(page, datos.correoDeSoporte, CLAVE);
    await page.goto(`/soporte/gestion?q=${folio}`);
    await expect(filas).toHaveCount(2);
    await filas.nth(1).getByRole('link', { name: folio }).click();
    await page.waitForURL(/\/soporte\/[0-9a-f-]+$/);
    await page.getByRole('button', { name: 'Resolver', exact: true }).click();
    const resolver = page.getByRole('dialog', { name: `Resolver el ticket ${folio}` });
    await expect(resolver).toBeVisible();
    await resolver.getByLabel('Solución').fill('Se corrigió el permiso de descarga.');
    await resolver.getByRole('button', { name: 'Resolver', exact: true }).click();
    await expect(page.getByText(`Se resolvió el ticket ${folio}.`)).toBeVisible({
      timeout: 15_000,
    });
    await expect(resolver).toHaveCount(0);
    await expect(principal.getByText('Resuelto', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
    const cerrar = page.getByRole('alertdialog', { name: `Cerrar el ticket ${folio}` });
    await expect(cerrar).toBeVisible();
    await cerrar.getByRole('button', { name: 'Cerrar ticket' }).click();
    await expect(page.getByText(`Se cerró el ticket ${folio}.`)).toBeVisible({ timeout: 15_000 });
    await expect(cerrar).toHaveCount(0);
    await expect(principal.getByText('Cerrado', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cerrar', exact: true })).toHaveCount(0);
    for (const paso of [
      'Registro del ticket',
      'Asignación del responsable',
      'Reclasificación',
      'Respuesta de soporte',
      'Comentario',
      'Solución',
      'Cierre',
    ]) {
      await expect(historial.getByRole('heading', { name: paso, exact: true })).toBeVisible();
    }
    await sinDesbordeHorizontal(page);

    // La pestaña «Historial» muestra los cambios del ticket en la bitácora.
    await page
      .getByRole('navigation', { name: 'Secciones del ticket' })
      .getByRole('link', { name: 'Historial', exact: true })
      .click();
    await page.waitForURL(/\/soporte\/[0-9a-f-]+\/historial$/);
    const eventos = page.getByRole('table', { name: `Historial de ${folio}` }).getByRole('row');
    await expect(eventos).toHaveCount(8);
    await expect(eventos.nth(1)).toContainText(`Cerró el ticket ${folio}`);
    await expect(
      eventos.filter({ hasText: `Reclasificó el ticket ${folio} de nivel Medio a Alto` }),
    ).toHaveCount(1);
    await expect(eventos.nth(7)).toContainText(`Registró el ticket ${folio}: ${titulo}`);
    await sinDesbordeHorizontal(page);
  });
});

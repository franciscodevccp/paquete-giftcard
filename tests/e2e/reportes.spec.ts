import { readFileSync } from 'node:fs';

import { expect, test, type Locator, type Page } from '@playwright/test';

import {
  correoDePrueba,
  crearUsuarioDePrueba,
  hayBaseLocal,
  MOTIVO_SIN_BASE_LOCAL,
  prepararReportesDePrueba,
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
 * Reportes de tarjetas (T9.2: H.1, H.2, H.3; RN-124, RN-125, RN-126, RN-129) y su exportación a
 * Excel y a PDF (T9.3: H.12, H.13). Los consulta una
 * cuenta propia de la prueba con el rol «Auditor» solo sobre una unidad que crea cada corrida y cada
 * perfil en la base del equipo, con cuatro tarjetas: así cada reporte cuenta solo lo de la prueba.
 * Con `E2E_URL` se omite.
 */

const CLAVE = 'clave-de-prueba-larga-e2e';
const PROVEEDOR = 'Emisora de Tarjetas Demo SpA · 76.543.210-3';
const ORDEN_DE_COMPRA = 'Orden de compra OC-DEMO-2026-01';

/** El texto de cada celda de la fila. */
async function celdas(fila: Locator): Promise<string[]> {
  return (await fila.getByRole('cell').allTextContents()).map((texto) => texto.trim());
}

/** Las filas de resultados de la tabla del reporte, sin el encabezado ni la fila «Total». */
function filasDe(tabla: Locator): Locator {
  return tabla.locator('tbody').getByRole('row');
}

/** La fila «Total» del pie de la tabla. */
function totalDe(tabla: Locator): Locator {
  return tabla.locator('tfoot').getByRole('row');
}

/** Abre un reporte desde el índice y espera su dirección y su título. */
async function abrirReporte(page: Page, titulo: string, clave: string): Promise<Locator> {
  await page
    .getByRole('list', { name: 'Reportes' })
    .getByRole('link', { name: new RegExp(`^${titulo}`) })
    .click();
  await page.waitForURL((url) => url.pathname === `/reportes/${clave}`);
  await expect(page.getByRole('heading', { level: 1, name: titulo })).toBeVisible();
  return page.getByRole('table', { name: titulo });
}

/**
 * Descarga el reporte con el botón, revisa el nombre y los primeros bytes del archivo, y espera que
 * la pantalla lo confirme y que el aviso se cierre: en el teléfono, los avisos tapan la parte de
 * arriba de la pantalla mientras están abiertos.
 */
async function descargar(
  page: Page,
  boton: string,
  nombre: RegExp,
  inicio: string,
  aviso: string,
): Promise<void> {
  const descarga = page.waitForEvent('download');
  await page.getByRole('button', { name: boton, exact: true }).click();
  const archivo = await descarga;
  expect(archivo.suggestedFilename()).toMatch(nombre);
  expect(
    readFileSync(await archivo.path())
      .subarray(0, inicio.length)
      .toString('latin1'),
  ).toBe(inicio);
  await expect(page.getByText(aviso)).toBeVisible();
  await expect(page.getByText(aviso)).toBeHidden({ timeout: 10_000 });
}

/** Del reporte al índice, con el enlace de regreso. */
async function volverAlIndice(page: Page): Promise<void> {
  await page.getByRole('main').getByRole('link', { name: 'Reportes', exact: true }).click();
  await page.waitForURL((url) => url.pathname === '/reportes');
}

test.describe('H.1 H.2 H.3 reportes de tarjetas', () => {
  test.use({ storageState: SIN_SESION });

  test('H.1 H.2 H.3 H.12 H.13 RN-124 RN-129 abre los reportes desde el menú, los exporta a Excel y a PDF, filtra por período y por sus filtros, y cada fila lleva a lo que cuenta', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    // Recorrido largo por el índice, los tres reportes, el listado de tarjetas y una asignación.
    test.slow();
    const sufijo = sufijoDePrueba(informacion.project.name);
    const correo = correoDePrueba('reportes', informacion.project.name);
    crearUsuarioDePrueba(correo, CLAVE);
    const { folio, unidad, centro, encargada, tarjeta } = prepararReportesDePrueba(sufijo, correo);

    // RN-124: el menú lleva al índice, con el nombre exacto de cada reporte.
    await ingresar(page, correo, CLAVE);
    const menu = await menuPrincipal(page);
    await menu.getByRole('link', { name: 'Reportes', exact: true }).click();
    await page.waitForURL((url) => url.pathname === '/reportes');
    await expect(page.getByRole('heading', { level: 1, name: 'Reportes' })).toBeVisible();
    const indice = page.getByRole('list', { name: 'Reportes' });
    await expect(indice.getByRole('link')).toHaveCount(3);
    for (const titulo of [
      'Reporte de tarjetas adquiridas',
      'Reporte de tarjetas disponibles',
      'Reporte de tarjetas asignadas',
    ]) {
      await expect(indice.getByRole('link', { name: new RegExp(`^${titulo}`) })).toBeVisible();
    }
    await sinDesbordeHorizontal(page);

    // H.1: las cuatro tarjetas de la unidad, por proveedor y orden de compra, con su total.
    const adquiridas = await abrirReporte(
      page,
      'Reporte de tarjetas adquiridas',
      'tarjetas-adquiridas',
    );
    await expect(filasDe(adquiridas)).toHaveCount(1);
    expect(await celdas(filasDe(adquiridas))).toEqual([
      PROVEEDOR,
      ORDEN_DE_COMPRA,
      '4',
      '$100.000',
    ]);
    expect(await celdas(totalDe(adquiridas))).toEqual(['Total', '', '4', '$100.000']);
    await sinDesbordeHorizontal(page);

    // H.12 H.13: el reporte se descarga en Excel y en PDF, con los parámetros de la pantalla. Un
    // .xlsx es un ZIP: empieza con «PK».
    await descargar(
      page,
      'Exportar a Excel',
      /^reporte-tarjetas-adquiridas-\d{4}-\d{2}-\d{2}-\d{4}\.xlsx$/,
      'PK',
      'Se descargó el archivo de Excel.',
    );
    await descargar(
      page,
      'Exportar a PDF',
      /^reporte-tarjetas-adquiridas-\d{4}-\d{2}-\d{2}-\d{4}\.pdf$/,
      '%PDF-',
      'Se descargó el archivo PDF.',
    );

    // El período se aplica a la fecha de adquisición: en noviembre se adquirieron tres.
    await page.getByLabel('Desde', { exact: true }).fill('2026-11-01');
    await page.getByLabel('Hasta', { exact: true }).fill('2026-11-30');
    await expect(page).toHaveURL(
      (url) =>
        url.searchParams.get('desde') === '2026-11-01' &&
        url.searchParams.get('hasta') === '2026-11-30',
    );
    await expect(totalDe(adquiridas)).toContainText('$90.000');
    expect(await celdas(totalDe(adquiridas))).toEqual(['Total', '', '3', '$90.000']);

    // Un filtro propio del reporte: no hay tarjetas de convenios.
    await elegir(page, 'Tipo de origen', 'Convenio');
    await expect(page.getByText('No hay resultados con estos parámetros')).toBeVisible();

    // Sin filas no hay nada que exportar: los dos botones lo dicen una sola vez.
    await expect(
      page.getByRole('button', { name: 'Exportar a Excel', exact: true }),
    ).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Exportar a PDF', exact: true })).toBeDisabled();
    await expect(page.getByText('No hay filas que exportar con estos parámetros.')).toHaveCount(1);

    // H.2: las dos Disponibles de la unidad, con el vencimiento más cercano.
    await volverAlIndice(page);
    const disponibles = await abrirReporte(
      page,
      'Reporte de tarjetas disponibles',
      'tarjetas-disponibles',
    );
    await expect(filasDe(disponibles)).toHaveCount(1);
    expect(await celdas(filasDe(disponibles))).toEqual([
      unidad,
      'Biobío',
      '2',
      '$30.000',
      '30-06-2027',
    ]);
    expect(await celdas(totalDe(disponibles))).toEqual(['Total', '', '2', '$30.000', '']);
    await sinDesbordeHorizontal(page);

    // RN-129: la unidad lleva al listado de tarjetas con el estado Disponible, que muestra las mismas.
    await filasDe(disponibles).getByRole('link', { name: unidad }).click();
    await page.waitForURL(
      (url) => url.pathname === '/tarjetas' && url.searchParams.get('estado') === 'DISPONIBLE',
    );
    const listado = page.getByRole('table', { name: 'Tarjetas' });
    await expect(page.getByText('2 resultados', { exact: true })).toBeVisible();
    await expect(listado.getByRole('link', { name: tarjeta(1), exact: true })).toBeVisible();
    await expect(listado.getByRole('link', { name: tarjeta(2), exact: true })).toBeVisible();

    // H.3: las dos tarjetas asignadas, con su folio, su responsable y su centro.
    await page.goBack();
    await page.waitForURL((url) => url.pathname === '/reportes/tarjetas-disponibles');
    await volverAlIndice(page);
    const asignadas = await abrirReporte(
      page,
      'Reporte de tarjetas asignadas',
      'tarjetas-asignadas',
    );
    await expect(filasDe(asignadas)).toHaveCount(2);
    for (const [indiceDeFila, numero, monto] of [
      [0, 3, '$30.000'],
      [1, 4, '$40.000'],
    ] as const) {
      const fila = await celdas(filasDe(asignadas).nth(indiceDeFila));
      expect(fila[0]).toBe(tarjeta(numero));
      expect(fila[1]).toBe(folio);
      expect(fila[2]).toMatch(/^\d{2}-\d{2}-\d{4} \d{2}:\d{2}$/);
      expect(fila.slice(3)).toEqual([encargada, centro, 'Emitida', '—', monto]);
    }
    expect(await celdas(totalDe(asignadas))).toEqual(['Total', '', '', '', '', '', '', '$70.000']);
    await sinDesbordeHorizontal(page);

    // El orden por monto, de mayor a menor, se pide con dos clics en su encabezado.
    const columnaDeMonto = asignadas.getByRole('columnheader', { name: 'Monto asignado' });
    const porMonto = columnaDeMonto.getByRole('link');
    await porMonto.click();
    await expect(columnaDeMonto).toHaveAttribute('aria-sort', 'ascending');
    await porMonto.click();
    await expect(columnaDeMonto).toHaveAttribute('aria-sort', 'descending');
    await expect(page).toHaveURL(
      (url) => url.searchParams.get('orden') === 'monto' && url.searchParams.get('dir') === 'desc',
    );
    await expect(filasDe(asignadas).first().getByRole('cell').first()).toHaveText(tarjeta(4));

    // Ninguna se entregó todavía.
    await elegir(page, 'Estado de la asignación', 'Entregada');
    await expect(page.getByText('No hay resultados con estos parámetros')).toBeVisible();
    await elegir(page, 'Estado de la asignación', 'Emitida');
    await expect(filasDe(asignadas)).toHaveCount(2);

    // RN-129: el folio lleva al detalle de la asignación.
    await filasDe(asignadas).first().getByRole('link', { name: folio, exact: true }).click();
    await page.waitForURL((url) => url.pathname.startsWith('/asignaciones/'));
    await expect(page.getByRole('heading', { level: 1, name: folio })).toBeVisible();
  });
});

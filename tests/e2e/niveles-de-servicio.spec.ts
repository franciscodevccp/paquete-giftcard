import { expect, test, type Page } from '@playwright/test';

import {
  diaSinFeriado,
  hayBaseLocal,
  MOTIVO_SIN_BASE_LOCAL,
  prepararSoporteDePrueba,
  registrarTicketDePrueba,
} from './utilidades/datos';
import { elegir, ingresar, sinDesbordeHorizontal, sufijoDePrueba } from './utilidades/plataforma';
import { credencialesDePrueba, MOTIVO_SIN_CREDENCIALES, SIN_SESION } from './utilidades/sesion';

/**
 * Niveles de servicio y feriados (T10.2: K.8, K.10 a K.13). El administrador de la semilla agrega un
 * feriado y lo administra, y cambia los plazos de un nivel; quien registra un ticket y soporte ven sus
 * vencimientos y su cumplimiento. Los niveles son filas que comparten los perfiles: la prueba que los
 * cambia corre solo en escritorio y los deja como estaban. Los feriados no se borran: cada corrida
 * agrega un día libre de un año lejano, distinto en cada perfil. Con `E2E_URL` se omiten.
 */

const CLAVE = 'clave-de-prueba-larga-e2e';
const SOLO_EN_ESCRITORIO = 'Cambia filas que comparten los perfiles: corre solo en escritorio';

/** Año desde el que cada perfil toma días sin feriado, para que dos perfiles no tomen el mismo. */
const ANIO_DE_FERIADOS: Record<string, number> = { escritorio: 2070, android: 2080, iphone: 2090 };

/** «2070-01-02» → «02-01-2070». */
function comoSeMuestra(fecha: string): string {
  return fecha.split('-').reverse().join('-');
}

/** Cierra la sesión cuando los avisos ya no tapan la barra superior del teléfono. */
async function cerrarSesion(page: Page): Promise<void> {
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 15_000 });
  await page.getByRole('banner').getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/ingresar$/);
}

test.describe('K.8 feriados', () => {
  test('K.8 el administrador agrega un feriado, le cambia el nombre, lo desactiva y lo reactiva, y el historial muestra cada cambio', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    const sufijo = sufijoDePrueba(informacion.project.name);
    const fecha = diaSinFeriado(ANIO_DE_FERIADOS[informacion.project.name] ?? 2070);
    const dia = comoSeMuestra(fecha);
    const nombre = `Feriado de prueba ${sufijo}`;
    const nombreNuevo = `Feriado renombrado ${sufijo}`;
    const principal = page.getByRole('main');

    // Desde Administración llega a los feriados, que traen los nacionales.
    await page.goto('/administracion');
    await principal.getByRole('link', { name: /^Feriados/ }).click();
    await page.waitForURL((url) => url.pathname === '/administracion/feriados');
    await expect(page.getByRole('heading', { level: 1, name: 'Feriados' })).toBeVisible();
    await page.goto('/administracion/feriados?anio=2026&q=navidad');
    const feriados = page.getByRole('table', { name: 'Feriados' }).getByRole('row');
    await expect(feriados).toHaveCount(2);
    await expect(feriados.nth(1)).toContainText('25-12-2026');
    await expect(feriados.nth(1)).toContainText('viernes');
    await sinDesbordeHorizontal(page);

    // Un día que ya es feriado se rechaza junto al campo.
    await principal.getByRole('link', { name: 'Agregar feriado' }).click();
    await page.waitForURL((url) => url.pathname === '/administracion/feriados/nuevo');
    const agregar = principal.getByRole('button', { name: 'Agregar feriado' });
    await expect(agregar).toBeEnabled();
    await page.getByLabel('Fecha', { exact: true }).fill('2026-12-25');
    await page.getByLabel('Nombre', { exact: true }).fill(nombre);
    await agregar.click();
    await expect(principal.getByText('Ese día ya es feriado: «Navidad».')).toBeVisible();
    await sinDesbordeHorizontal(page);

    await page.getByLabel('Fecha', { exact: true }).fill(fecha);
    await agregar.click();
    await expect(page.getByText('Se agregó el feriado.')).toBeVisible({ timeout: 15_000 });
    await page.waitForURL(/\/administracion\/feriados\/[0-9a-f-]+$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${dia} · ${nombre}`);
    await expect(principal.getByText('Activo', { exact: true })).toBeVisible();
    const ficha = page.url();
    await sinDesbordeHorizontal(page);

    // Le cambia el nombre: la fecha no cambia.
    const guardar = principal.getByRole('button', { name: 'Guardar cambios' });
    await expect(guardar).toBeEnabled();
    await page.getByLabel('Nombre', { exact: true }).fill(nombreNuevo);
    await guardar.click();
    await expect(page.getByText('Se guardaron los cambios.')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${dia} · ${nombreNuevo}`);

    // Lo desactiva y lo reactiva, con confirmación.
    await principal.getByRole('button', { name: 'Desactivar' }).click();
    const desactivar = page.getByRole('alertdialog');
    await expect(desactivar).toContainText(`«${dia} · ${nombreNuevo}» volverá a contar`);
    await desactivar.getByRole('button', { name: 'Desactivar' }).click();
    await expect(page.getByText('Se desactivó el feriado.')).toBeVisible({ timeout: 15_000 });
    await expect(principal.getByText('Desactivado', { exact: true })).toBeVisible();
    await principal.getByRole('button', { name: 'Reactivar' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Reactivar' }).click();
    await expect(page.getByText('Se reactivó el feriado.')).toBeVisible({ timeout: 15_000 });
    await expect(principal.getByText('Activo', { exact: true })).toBeVisible();

    // El listado lo muestra en su año, y el historial muestra los cuatro cambios.
    await page.goto(`/administracion/feriados?anio=${fecha.slice(0, 4)}&q=${sufijo}`);
    await expect(feriados).toHaveCount(2);
    await expect(feriados.nth(1)).toContainText(dia);
    await expect(feriados.nth(1)).toContainText(nombreNuevo);
    await page.goto(ficha);
    await page
      .getByRole('navigation', { name: 'Secciones de la ficha' })
      .getByRole('link', { name: 'Historial' })
      .click();
    await page.waitForURL((url) => url.pathname.endsWith('/historial'));
    const historial = page
      .getByRole('table', { name: `Historial de ${dia} · ${nombreNuevo}` })
      .getByRole('row');
    await expect(historial).toHaveCount(5);
    await expect(historial.nth(1)).toContainText(`Reactivó el feriado del ${dia}: ${nombreNuevo}`);
    await expect(historial.nth(2)).toContainText(`Desactivó el feriado del ${dia}: ${nombreNuevo}`);
    await expect(historial.nth(3)).toContainText(
      `Cambió el nombre del feriado del ${dia}: ${nombreNuevo}`,
    );
    await expect(historial.nth(4)).toContainText(`Agregó el feriado del ${dia}: ${nombre}`);
    await sinDesbordeHorizontal(page);
  });
});

test.describe('K.10 K.11 K.12 K.13 tabla de niveles de servicio', () => {
  test('O.7 K.10 K.11 K.12 K.13 la tabla de niveles y la ficha de un nivel se recorren sin desplazar la página de lado', async ({
    page,
  }) => {
    test.skip(!credencialesDePrueba(), MOTIVO_SIN_CREDENCIALES);
    const principal = page.getByRole('main');

    await page.goto('/administracion');
    await principal.getByRole('link', { name: /^Niveles de servicio/ }).click();
    await page.waitForURL((url) => url.pathname === '/administracion/niveles-de-servicio');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Niveles de servicio' }),
    ).toBeVisible();
    const filas = page.getByRole('table', { name: 'Niveles de servicio' }).getByRole('row');
    await expect(filas).toHaveCount(5);
    await expect(filas.nth(1)).toContainText('Crítico');
    await expect(filas.nth(4)).toContainText('Bajo');
    await expect(principal.getByRole('region', { name: 'Horario hábil' })).toContainText(
      'de lunes a viernes, de 09:00 a 18:00',
    );
    await sinDesbordeHorizontal(page);

    await filas.nth(1).getByRole('link', { name: 'Crítico' }).click();
    await page.waitForURL((url) => url.pathname === '/administracion/niveles-de-servicio/CRITICO');
    await expect(page.getByRole('heading', { level: 1, name: 'Nivel Crítico' })).toBeVisible();
    await expect(principal.getByRole('region', { name: 'Plazos del nivel' })).toContainText(
      'Respuesta en 4 horas hábiles y solución en 24 horas hábiles',
    );
    await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeVisible();
    await sinDesbordeHorizontal(page);
  });

  test('K.11 el administrador cambia los plazos del nivel Alto: rigen para los tickets nuevos, y el cambio queda en el historial', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    test.skip(informacion.project.name !== 'escritorio', SOLO_EN_ESCRITORIO);
    const sufijo = sufijoDePrueba(informacion.project.name);
    const datos = prepararSoporteDePrueba(sufijo, CLAVE);
    const principal = page.getByRole('main');
    const plazoDeRespuesta = page.getByLabel('Plazo de respuesta', { exact: true });
    const guardar = principal.getByRole('button', { name: 'Guardar cambios' });
    // La ficha muestra también los valores de las bases: se lee el plazo vigente.
    const respuestaMaxima = principal
      .getByRole('region', { name: 'Plazos del nivel' })
      .locator('dt:text-is("Respuesta máxima") + dd');

    await page.goto('/administracion/niveles-de-servicio');
    // Las filas van de Crítico a Bajo: Alto es la segunda.
    const alto = page.getByRole('table', { name: 'Niveles de servicio' }).getByRole('row').nth(2);
    await expect(alto).toContainText('8 horas hábiles');
    await expect(alto).toContainText('3 días hábiles');
    await alto.getByRole('link', { name: 'Alto' }).click();
    await page.waitForURL((url) => url.pathname === '/administracion/niveles-de-servicio/ALTO');
    await expect(page.getByRole('heading', { level: 1, name: 'Nivel Alto' })).toBeVisible();
    const ficha = page.url();

    // Un plazo fuera del rango se rechaza junto al campo.
    await expect(guardar).toBeEnabled();
    await plazoDeRespuesta.fill('0');
    await guardar.click();
    await expect(principal.getByText('El plazo de respuesta va de 1 a 999.')).toBeVisible();

    await plazoDeRespuesta.fill('6');
    await guardar.click();
    await expect(page.getByText('Se guardaron los plazos.')).toBeVisible({ timeout: 15_000 });
    try {
      await expect(respuestaMaxima).toHaveText('6 horas hábiles');
      // Un ticket Alto registrado desde ahora vence con el plazo nuevo.
      const folio = registrarTicketDePrueba(
        datos.correoDeQuienRegistra,
        `Plazo nuevo ${sufijo}`,
        'ALTO',
      );
      await page.goto(`/soporte/gestion?q=${folio}`);
      const filas = page.getByRole('table', { name: 'Gestión de tickets' }).getByRole('row');
      await expect(filas).toHaveCount(2);
      await filas.nth(1).getByRole('link', { name: folio }).click();
      await page.waitForURL(/\/soporte\/[0-9a-f-]+$/);
      const niveles = principal.getByRole('region', { name: 'Niveles de servicio' });
      await expect(niveles).toContainText('6 horas hábiles');
      await expect(niveles).toContainText('3 días hábiles');
    } finally {
      // Vuelve a los plazos de las bases aunque algo falle.
      await page.goto(ficha);
      await expect(guardar).toBeEnabled();
      await plazoDeRespuesta.fill('8');
      await guardar.click();
      await expect(page.getByText('Se guardaron los plazos.')).toBeVisible({ timeout: 15_000 });
    }
    await expect(respuestaMaxima).toHaveText('8 horas hábiles');

    // Los dos cambios quedan en el historial del nivel, el más reciente primero.
    await page
      .getByRole('navigation', { name: 'Secciones de la ficha' })
      .getByRole('link', { name: 'Historial' })
      .click();
    await page.waitForURL((url) => url.pathname.endsWith('/historial'));
    const historial = page.getByRole('table', { name: 'Historial de Nivel Alto' }).getByRole('row');
    await expect(historial.nth(1)).toContainText(
      'Cambió los plazos del nivel Alto: respuesta en 8 horas hábiles y solución en 3 días hábiles',
    );
    await expect(historial.nth(2)).toContainText(
      'Cambió los plazos del nivel Alto: respuesta en 6 horas hábiles y solución en 3 días hábiles',
    );
  });
});

test.describe('K.10 K.11 K.12 K.13 plazos de los tickets', () => {
  test.use({ storageState: SIN_SESION });

  test('K.10 K.11 K.12 K.13 quien registra un ticket ve sus plazos, y soporte lo encuentra con el filtro «Plazo» y al responder cumple el de respuesta', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    // Recorrido con dos cuentas que se turnan.
    test.slow();
    const sufijo = sufijoDePrueba(informacion.project.name);
    const datos = prepararSoporteDePrueba(sufijo, CLAVE);
    const folio = registrarTicketDePrueba(datos.correoDeQuienRegistra, `Plazos ${sufijo}`);
    const principal = page.getByRole('main');
    const niveles = principal.getByRole('region', { name: 'Niveles de servicio' });

    // «Mis tickets» muestra el plazo de respuesta que corre.
    await ingresar(page, datos.correoDeQuienRegistra, CLAVE);
    await page.goto('/soporte');
    const mios = page.getByRole('table', { name: 'Mis tickets' }).getByRole('row');
    await expect(mios).toHaveCount(2);
    await expect(mios.nth(1)).toContainText('En plazo');
    await expect(mios.nth(1)).toContainText('Respuesta ·');
    await sinDesbordeHorizontal(page);

    // El detalle muestra el plazo máximo de cada uno, su vencimiento y su cumplimiento.
    await mios.nth(1).getByRole('link', { name: folio }).click();
    await page.waitForURL(/\/soporte\/[0-9a-f-]+$/);
    await expect(niveles.getByRole('row').filter({ hasText: 'Respuesta' })).toContainText(
      '1 día hábil',
    );
    await expect(niveles.getByRole('row').filter({ hasText: 'Solución' })).toContainText(
      '5 días hábiles',
    );
    await expect(niveles.getByText('En plazo', { exact: true })).toHaveCount(2);
    await expect(niveles).toContainText('de lunes a viernes, de 09:00 a 18:00, sin feriados');
    await sinDesbordeHorizontal(page);
    await cerrarSesion(page);

    // Soporte lo encuentra entre los que están en plazo, no entre los vencidos.
    await ingresar(page, datos.correoDeSoporte, CLAVE);
    const filas = page.getByRole('table', { name: 'Gestión de tickets' }).getByRole('row');
    await page.goto(`/soporte/gestion?q=${folio}&plazo=vencidos`);
    await expect(principal.getByText('No hay tickets con estos filtros')).toBeVisible();
    await page.goto(`/soporte/gestion?q=${folio}&plazo=en_plazo`);
    await expect(filas).toHaveCount(2);
    await expect(filas.nth(1)).toContainText('En plazo');
    await sinDesbordeHorizontal(page);

    // Responde a tiempo: la respuesta se cumple y la solución sigue en plazo.
    await filas.nth(1).getByRole('link', { name: folio }).click();
    await page.waitForURL(/\/soporte\/[0-9a-f-]+$/);
    await page.getByRole('button', { name: 'Responder', exact: true }).click();
    const responder = page.getByRole('dialog', { name: `Responder el ticket ${folio}` });
    await expect(responder).toBeVisible();
    await responder
      .getByLabel('Respuesta')
      .fill('Lo estamos revisando. Le avisaremos cuando esté corregido.');
    await elegir(page, 'Estado del ticket', 'En atención');
    await responder.getByRole('button', { name: 'Responder', exact: true }).click();
    await expect(page.getByText(`Se registró la respuesta al ticket ${folio}.`)).toBeVisible({
      timeout: 15_000,
    });
    await expect(responder).toHaveCount(0);
    await expect(niveles.getByRole('row').filter({ hasText: 'Respuesta' })).toContainText(
      'Cumplido',
    );
    await expect(niveles.getByRole('row').filter({ hasText: 'Solución' })).toContainText(
      'En plazo',
    );
    await sinDesbordeHorizontal(page);
  });
});

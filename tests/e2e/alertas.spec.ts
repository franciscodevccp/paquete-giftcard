import { expect, test, type Page } from '@playwright/test';

import {
  asignarRolDePrueba,
  correoDePrueba,
  crearUsuarioDePrueba,
  hayBaseLocal,
  MOTIVO_SIN_BASE_LOCAL,
  prepararAlertasDePrueba,
} from './utilidades/datos';
import {
  ingresar,
  menuPrincipal,
  sinDesbordeHorizontal,
  sufijoDePrueba,
} from './utilidades/plataforma';
import { SIN_SESION } from './utilidades/sesion';

/**
 * Centro de alertas y notificaciones (T7.2: F.6, F.7, I.1 a I.4). La responsable de una tarjeta que
 * vence en 10 días, entregada a su cargo, recibe la alerta «Tarjeta por vencer» que generó el motor
 * (T7.1): la ve en Inicio, en la campana y en el centro de alertas, y la abre. La administración
 * edita una regla y su umbral, y deja todo como estaba. Los datos son propios de cada corrida y cada
 * perfil, en la base del equipo. Con `E2E_URL` se omiten.
 */

const CLAVE = 'clave-de-prueba-larga-e2e';

/** El botón de la campana, por su nombre: «Notificaciones, N sin leer». */
function campana(page: Page, nombre: string | RegExp) {
  return page.getByRole('banner').getByRole('button', { name: nombre });
}

test.describe('I.1 alertas y notificaciones', () => {
  test.use({ storageState: SIN_SESION });

  test('F.6 I.1 I.2 la responsable ve la alerta de su tarjeta en Inicio, en la campana y en el centro de alertas, cada alerta enlaza a su tarjeta y la notificación queda leída', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    // Recorrido largo: Inicio, la campana, la ficha, el centro de alertas y las notificaciones.
    test.slow();
    const datos = prepararAlertasDePrueba(sufijoDePrueba(informacion.project.name), CLAVE);
    const principal = page.getByRole('main');

    await ingresar(page, datos.correoDeLaResponsable, CLAVE);

    // Inicio muestra las alertas activas de su unidad, por tipo.
    await expect(
      principal
        .getByRole('region', { name: 'Alertas activas', exact: true })
        .getByRole('link', { name: /Tarjeta por vencer/ }),
    ).toContainText('1');

    // La campana cuenta la notificación sin leer. Al abrirla, la notificación lleva a la tarjeta.
    await campana(page, 'Notificaciones, 1 sin leer').click();
    await page.getByRole('dialog').getByRole('link', { name: datos.alerta }).click();
    await page.waitForURL(/\/tarjetas\/[0-9a-f-]+$/);
    await expect(principal.getByRole('heading', { level: 1 })).toHaveText(datos.tarjeta);
    await expect(campana(page, 'Notificaciones, ninguna sin leer')).toBeVisible();

    // El centro de alertas: el contador del tipo filtra la lista, y la alerta enlaza a su tarjeta.
    await (await menuPrincipal(page)).getByRole('link', { name: 'Alertas', exact: true }).click();
    await page.waitForURL((url) => url.pathname === '/alertas');
    await expect(principal.getByRole('heading', { level: 1, name: 'Alertas' })).toBeVisible();
    await principal
      .getByRole('region', { name: /Alertas activas por tipo/ })
      .getByRole('link', { name: /Tarjeta por vencer/ })
      .click();
    await page.waitForURL((url) => url.searchParams.get('tipo') === 'TARJETA_POR_VENCER');
    const filas = principal.getByRole('table', { name: 'Alertas activas' }).getByRole('row');
    await expect(filas).toHaveCount(2);
    await expect(filas.nth(1)).toContainText('Advertencia');
    await expect(filas.nth(1)).toContainText(datos.unidad);
    await sinDesbordeHorizontal(page);

    // La pestaña «Resueltas» todavía no tiene alertas de su unidad.
    await principal
      .getByRole('navigation', { name: 'Alertas activas y resueltas' })
      .getByRole('link', { name: 'Resueltas' })
      .click();
    await page.waitForURL((url) => url.pathname === '/alertas/resueltas');
    await expect(principal.getByText('No hay alertas resueltas')).toBeVisible();
    await page.goBack();
    await page.waitForURL((url) => url.pathname === '/alertas');
    await principal
      .getByRole('table', { name: 'Alertas activas' })
      .getByRole('link', { name: datos.alerta })
      .click();
    await page.waitForURL(/\/tarjetas\/[0-9a-f-]+$/);
    await expect(principal.getByRole('heading', { level: 1 })).toHaveText(datos.tarjeta);

    // «Mis notificaciones», desde la campana, la muestra leída.
    await campana(page, /^Notificaciones/).click();
    await page
      .getByRole('dialog')
      .getByRole('link', { name: 'Ver todas las notificaciones' })
      .click();
    await page.waitForURL((url) => url.pathname === '/notificaciones');
    const notificaciones = principal
      .getByRole('table', { name: 'Mis notificaciones' })
      .getByRole('row');
    await expect(notificaciones).toHaveCount(2);
    await expect(notificaciones.nth(1)).toContainText(datos.alerta);
    await expect(notificaciones.nth(1)).toContainText('Leída');
    await sinDesbordeHorizontal(page);
  });

  test('I.1 RN-95 la administración cambia los canales y el umbral de una regla de alerta en «Reglas de alerta», y el cambio queda en su historial', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    test.slow();
    const correo = correoDePrueba('reglas-de-alerta', informacion.project.name);
    crearUsuarioDePrueba(correo, CLAVE);
    asignarRolDePrueba(correo, 'Administrador de plataforma');
    const principal = page.getByRole('main');

    await ingresar(page, correo, CLAVE);
    await (await menuPrincipal(page)).getByRole('link', { name: 'Administración' }).click();
    await page.waitForURL((url) => url.pathname === '/administracion');
    await principal.getByRole('link', { name: /Reglas de alerta/ }).click();
    await page.waitForURL((url) => url.pathname === '/administracion/alertas');
    const reglas = principal.getByRole('table', { name: 'Reglas de alerta' });
    await expect(reglas.getByRole('row')).toHaveCount(6);
    await expect(principal.getByRole('region', { name: 'Recordatorios' })).toBeVisible();
    await sinDesbordeHorizontal(page);
    await reglas.getByRole('link', { name: 'Tarjeta por vencer' }).click();
    await page.waitForURL(/\/administracion\/alertas\/[0-9a-f-]+$/);
    await expect(
      principal.getByRole('heading', { level: 1, name: 'Tarjeta por vencer' }),
    ).toBeVisible();
    const datosDeLaRegla = principal.getByRole('region', { name: 'Datos de la regla' });
    const ficha = page.url();

    // Apaga el canal de correo y lo vuelve a encender, que es como viene la regla: las alertas por
    // correo (T7.3) lo usan. Si una corrida anterior lo dejó apagado, solo lo enciende.
    const casilla = principal.getByRole('checkbox', { name: 'Correo', exact: true });
    const guardarRegla = page.getByRole('button', { name: 'Guardar regla' });
    const guardarCanal = async (conCorreo: boolean) => {
      await casilla.setChecked(conCorreo);
      await guardarRegla.click();
      await expect(page.getByText(/^Se guardó la regla\./).first()).toBeVisible();
      await expect(datosDeLaRegla).toContainText(conCorreo ? 'Plataforma y correo' : 'Plataforma');
    };
    await expect(guardarRegla).toBeEnabled();
    try {
      if (await casilla.isChecked()) await guardarCanal(false);
    } finally {
      // Lo vuelve a encender aunque algo falle.
      await page.goto(ficha);
      await expect(guardarRegla).toBeEnabled();
      await guardarCanal(true);
    }

    // Cambia el umbral en días, que es un parámetro, y lo deja como estaba.
    const umbral = principal.getByRole('region', { name: 'Umbral en días' });
    const valor = umbral.getByLabel('Valor');
    const antes = await valor.inputValue();
    for (const nuevo of [String(Number(antes) + 1), antes]) {
      await valor.fill(nuevo);
      await umbral.getByRole('button', { name: 'Guardar valor' }).click();
      await expect(page.getByText(/^Se guardó el parámetro\./).first()).toBeVisible();
      await expect(datosDeLaRegla).toContainText(`${nuevo} días`);
    }
    await sinDesbordeHorizontal(page);

    // El historial de la regla muestra los dos cambios.
    await principal
      .getByRole('navigation', { name: 'Secciones de la ficha' })
      .getByRole('link', { name: 'Historial' })
      .click();
    await page.waitForURL(/\/administracion\/alertas\/[0-9a-f-]+\/historial$/);
    await expect(
      principal.getByText('Editó la regla de alerta «Tarjeta por vencer»').first(),
    ).toBeVisible();
  });
});

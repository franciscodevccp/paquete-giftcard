import { expect, test } from '@playwright/test';

import {
  asignarRolDePrueba,
  correoDePrueba,
  crearUsuarioDePrueba,
  hayBaseLocal,
  MOTIVO_SIN_BASE_LOCAL,
  prepararAlertasDePrueba,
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
 * Alertas por correo (T7.3: O.14). La responsable de una tarjeta que vence en 10 días elige en «Mi
 * cuenta» cómo recibe cada alerta, y la administración envía una alerta de prueba y revisa la
 * bandeja de salida en «Correos enviados». En el equipo el correo se escribe en la consola del
 * servidor y el proceso de trabajos no corre: el correo de la alerta queda «En cola», y la alerta de
 * prueba, que se envía en el acto, «Enviado». Los datos son propios de cada corrida y cada perfil, en
 * la base del equipo. Con `E2E_URL` se omiten.
 */

const CLAVE = 'clave-de-prueba-larga-e2e';

test.describe('O.14 alertas por correo', () => {
  test.use({ storageState: SIN_SESION });

  test('O.14 la responsable elige en «Mi cuenta» cómo recibe cada alerta, y la preferencia queda guardada', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    test.slow();
    const datos = prepararAlertasDePrueba(sufijoDePrueba(informacion.project.name), CLAVE);
    const principal = page.getByRole('main');

    await ingresar(page, datos.correoDeLaResponsable, CLAVE);
    await page.getByRole('banner').getByRole('link', { name: 'Mi cuenta' }).click();
    await page.waitForURL((url) => url.pathname === '/mi-cuenta');
    await principal.getByRole('link', { name: 'Elegir cómo recibo las alertas' }).click();
    await page.waitForURL((url) => url.pathname === '/mi-cuenta/notificaciones');
    await expect(
      principal.getByRole('heading', { level: 1, name: 'Notificaciones' }),
    ).toBeVisible();

    // Le llegan las alertas de las tarjetas a su cargo, y todas parten en la plataforma y por correo,
    // al momento.
    const guardar = principal.getByRole('button', { name: 'Guardar preferencias' });
    await expect(guardar).toBeEnabled();
    for (const tipo of [
      'Rendición pendiente',
      'Plazo por vencer',
      'Plazo vencido',
      'Tarjeta por vencer',
    ]) {
      const grupo = principal.getByRole('group', { name: tipo, exact: true });
      await expect(grupo.getByRole('checkbox', { name: 'En la plataforma' })).toBeChecked();
      await expect(grupo.getByRole('checkbox', { name: 'Por correo' })).toBeChecked();
      await expect(grupo.getByRole('radio', { name: 'Al momento' })).toBeChecked();
    }
    await expect(principal.getByRole('group', { name: 'Bitácora alterada' })).toHaveCount(0);

    // «Tarjeta por vencer» por correo en el resumen diario, y «Plazo vencido» sin correo.
    const tarjetaPorVencer = principal.getByRole('group', {
      name: 'Tarjeta por vencer',
      exact: true,
    });
    const plazoVencido = principal.getByRole('group', { name: 'Plazo vencido', exact: true });
    await tarjetaPorVencer.getByRole('radio', { name: 'Resumen diario, a las 08:00' }).check();
    await plazoVencido.getByRole('checkbox', { name: 'Por correo' }).uncheck();
    await expect(plazoVencido.getByRole('radio', { name: 'Al momento' })).toBeDisabled();
    await sinDesbordeHorizontal(page);
    await guardar.click();
    await expect(
      page.getByText('Se guardaron sus preferencias. Rigen desde la próxima revisión de alertas.'),
    ).toBeVisible();

    // Al volver a la página, las preferencias siguen guardadas.
    await page.reload();
    await expect(guardar).toBeEnabled();
    await expect(
      tarjetaPorVencer.getByRole('radio', { name: 'Resumen diario, a las 08:00' }),
    ).toBeChecked();
    await expect(
      tarjetaPorVencer.getByRole('checkbox', { name: 'En la plataforma' }),
    ).toBeChecked();
    await expect(plazoVencido.getByRole('checkbox', { name: 'Por correo' })).not.toBeChecked();
    await expect(plazoVencido.getByRole('checkbox', { name: 'En la plataforma' })).toBeChecked();
  });

  test('O.14 la administración envía una alerta de prueba a su correo y revisa en «Correos enviados» el correo de una alerta nueva', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    test.slow();
    // El motor de alertas ya corrió: el correo de «Tarjeta por vencer» de la responsable está en cola.
    const datos = prepararAlertasDePrueba(sufijoDePrueba(informacion.project.name), CLAVE);
    const correo = correoDePrueba('correos-enviados', informacion.project.name);
    crearUsuarioDePrueba(correo, CLAVE);
    asignarRolDePrueba(correo, 'Administrador de plataforma');
    const principal = page.getByRole('main');

    await ingresar(page, correo, CLAVE);
    await (await menuPrincipal(page)).getByRole('link', { name: 'Administración' }).click();
    await page.waitForURL((url) => url.pathname === '/administracion');
    await principal.getByRole('link', { name: /Correos enviados/ }).click();
    await page.waitForURL((url) => url.pathname === '/administracion/correos');
    await expect(
      principal.getByRole('heading', { level: 1, name: 'Correos enviados' }),
    ).toBeVisible();

    // La alerta de prueba va al correo de la cuenta, y se envía en el acto.
    const enviar = principal.getByRole('button', { name: 'Enviar alerta de prueba a mi correo' });
    await expect(enviar).toBeEnabled();
    await expect(principal.getByLabel('Correo de destino')).toHaveValue(correo);
    await enviar.click();
    await expect(
      page.getByText(
        `Se pidió el envío de la alerta de prueba a ${correo}. Su estado aparece en la bandeja de salida.`,
      ),
    ).toBeVisible();

    const bandeja = principal.getByRole('table', { name: 'Bandeja de salida' }).getByRole('row');
    const buscar = async (texto: string) => {
      await principal.getByLabel('Buscar por destinatario o asunto').fill(texto);
      await page.waitForURL((url) => url.searchParams.get('q') === texto);
    };
    await buscar(correo);
    await expect(bandeja).toHaveCount(2);
    await expect(bandeja.nth(1)).toContainText('Alerta de prueba · ');
    await expect(bandeja.nth(1)).toContainText('Enviado');
    await sinDesbordeHorizontal(page);

    // El correo de la alerta nueva de la responsable, con su tipo y su tarjeta, espera en la cola.
    await buscar(datos.correoDeLaResponsable);
    await elegir(page, 'Estado', 'En cola');
    await page.waitForURL((url) => url.searchParams.get('estado') === 'EN_COLA');
    await expect(bandeja).toHaveCount(2);
    await expect(bandeja.nth(1)).toContainText(`Alerta: ${datos.alerta}`);
    await expect(bandeja.nth(1)).toContainText('En cola');
    await sinDesbordeHorizontal(page);
  });
});

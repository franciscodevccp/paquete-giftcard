import { expect, test, type Page } from '@playwright/test';

import { digitoVerificador, formatearRut } from '../../src/lib/rut';

import {
  asignarRolDePrueba,
  correoDePrueba,
  crearCatalogosDePrueba,
  crearUsuarioDePrueba,
  hayBaseLocal,
  MOTIVO_SIN_BASE_LOCAL,
} from './utilidades/datos';
import { elegir, ingresar, sufijoDePrueba } from './utilidades/plataforma';
import { credencialesDePrueba, MOTIVO_SIN_CREDENCIALES, SIN_SESION } from './utilidades/sesion';

/**
 * Registro individual de tarjetas y sus catálogos (T2.1: C.1, C.3 a C.7). El registro lo hace una
 * cuenta propia de la prueba con el rol «Gestión nacional»; los catálogos, la cuenta del
 * administrador de la semilla. Cada corrida y cada perfil crea sus propios datos en la base del
 * equipo, y con `E2E_URL` se omiten.
 */

const CLAVE = 'clave-de-prueba-larga-e2e';

/** RUT de un proveedor propio de la prueba, con su dígito verificador y con uno equivocado. */
function rutDePrueba(): { correcto: string; equivocado: string } {
  const cuerpo = 50_000_000 + Math.floor(Math.random() * 40_000_000);
  const digito = digitoVerificador(cuerpo);
  return {
    correcto: formatearRut(`${cuerpo}-${digito}`),
    equivocado: formatearRut(`${cuerpo}-${digito === '0' ? '1' : '0'}`),
  };
}

/** Ninguna pantalla requiere desplazar la página completa de lado (O.7). */
async function sinDesbordeHorizontal(page: Page): Promise<void> {
  const desborde = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(desborde, page.url()).toBeLessThanOrEqual(0);
}

test.describe('C.1 registro individual de tarjetas', () => {
  test.use({ storageState: SIN_SESION });

  test('C.1 C.3 C.4 C.5 C.6 C.7 registra una tarjeta con un proveedor y un origen creados en el momento, sin campo para la clave, y rechaza el identificador repetido', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    const sufijo = sufijoDePrueba(informacion.project.name);
    const correo = correoDePrueba('registro-de-tarjetas', informacion.project.name);
    crearUsuarioDePrueba(correo, CLAVE);
    asignarRolDePrueba(correo, 'Gestión nacional');
    const { imputacion, cuenta } = crearCatalogosDePrueba(sufijo);
    const rut = rutDePrueba();
    const principal = page.getByRole('main');
    const identificador = page.getByLabel('Identificador de la tarjeta');
    const registrar = page.getByRole('button', { name: 'Registrar tarjeta' });

    await ingresar(page, correo, CLAVE);
    await page.goto('/tarjetas/nueva');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Registro individual de tarjetas' }),
    ).toBeVisible();
    await expect(registrar).toBeEnabled();
    await sinDesbordeHorizontal(page);
    // C.7 Ningún campo pide la clave, el PIN ni el código de canje.
    await expect(principal.getByLabel(/clave|PIN|canje/i)).toHaveCount(0);
    await identificador.fill(`e2e-${sufijo.toLowerCase()}`);

    // C.4 El proveedor se crea en el momento, con su RUT comprobado, y queda elegido.
    await page.getByRole('button', { name: 'Crear proveedor' }).click();
    const dialogoDeProveedor = page.getByRole('dialog', { name: 'Crear proveedor' });
    const crearProveedor = dialogoDeProveedor.getByRole('button', { name: 'Crear proveedor' });
    await expect(crearProveedor).toBeEnabled();
    await dialogoDeProveedor.getByLabel('RUT', { exact: true }).fill(rut.equivocado);
    await dialogoDeProveedor
      .getByLabel('Razón social', { exact: true })
      .fill(`Proveedor de prueba ${sufijo}`);
    await crearProveedor.click();
    await expect(
      dialogoDeProveedor.getByText(
        'El RUT no es válido: revise el número y el dígito verificador.',
      ),
    ).toBeVisible();
    await dialogoDeProveedor.getByLabel('RUT', { exact: true }).fill(rut.correcto);
    await crearProveedor.click();
    await expect(dialogoDeProveedor).toBeHidden();
    await expect(page.getByLabel('Proveedor', { exact: true })).toContainText(
      `Proveedor de prueba ${sufijo} · ${rut.correcto}`,
    );

    // C.3 La orden de compra también se crea en el momento y queda elegida.
    await page.getByRole('button', { name: 'Crear origen' }).click();
    const dialogoDeOrigen = page.getByRole('dialog', { name: 'Crear origen de la adquisición' });
    const crearOrigen = dialogoDeOrigen.getByRole('button', { name: 'Crear origen' });
    await expect(crearOrigen).toBeEnabled();
    await dialogoDeOrigen.getByLabel('Número', { exact: true }).fill(`oc ${sufijo}`);
    await crearOrigen.click();
    await expect(dialogoDeOrigen).toBeHidden();
    await expect(page.getByLabel('Origen de la adquisición', { exact: true })).toContainText(
      `Orden de compra OC${sufijo}`,
    );

    // C.5 y C.6 El monto en pesos, la imputación y la cuenta contable; la fecha queda fija.
    await page.getByLabel('Monto asignado').fill('50.000');
    await elegir(page, 'Imputación presupuestaria', imputacion);
    await elegir(page, 'Cuenta contable', cuenta);
    await page.getByLabel('Fecha de adquisición').fill('2026-11-30');
    // La unidad propuesta es la principal de la cuenta.
    await expect(page.getByLabel('Unidad que custodia', { exact: true })).toContainText(
      'NAC · Dirección Nacional',
    );
    await registrar.click();
    await expect(principal.getByRole('status')).toContainText(
      `Se registró la tarjeta E2E-${sufijo}.`,
    );
    // Queda lista para otra tarjeta: sin identificador y con los demás datos.
    await expect(identificador).toHaveValue('');
    await expect(page.getByLabel('Monto asignado')).toHaveValue('50.000');

    // C.7 El mismo identificador, con otras mayúsculas y espacios, se rechaza junto al campo.
    await identificador.fill(`E2E - ${sufijo.toLowerCase()}`);
    await registrar.click();
    await expect(
      page.getByText(
        `Ya existe una tarjeta con el identificador E2E-${sufijo}. Revise el número: no se aceptan repetidos, aunque cambien las mayúsculas o los espacios.`,
      ),
    ).toBeVisible();
  });
});

test.describe('C.6 catálogos de adquisición', () => {
  test('C.6 el administrador crea una imputación presupuestaria, la edita y la desactiva, y cada cambio queda en el historial', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    const sufijo = sufijoDePrueba(informacion.project.name);
    const codigo = `IP-${sufijo}`;
    const denominacion = `Imputación ${sufijo}`;
    const editada = `Imputación editada ${sufijo}`;
    const principal = page.getByRole('main');
    const imputaciones = page.getByRole('table', { name: 'Imputaciones presupuestarias' });
    const fila = imputaciones.getByRole('row').filter({ hasText: codigo });

    await page.goto('/administracion/catalogos');
    await page
      .getByRole('table', { name: 'Catálogos de adquisición' })
      .getByRole('link', { name: 'Imputaciones presupuestarias' })
      .click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Imputaciones presupuestarias' }),
    ).toBeVisible();

    // La crea: el subtítulo lleva de 1 a 3 dígitos y el código se guarda en mayúsculas.
    await principal.getByRole('link', { name: 'Nueva imputación' }).click();
    const crear = page.getByRole('button', { name: 'Crear imputación presupuestaria' });
    await expect(crear).toBeEnabled();
    await page.getByLabel('Código', { exact: true }).fill(codigo.toLowerCase());
    await page.getByLabel('Subtítulo', { exact: true }).fill('2401');
    await page.getByLabel('Ítem', { exact: true }).fill('01');
    await page.getByLabel('Asignación', { exact: true }).fill('004');
    await page.getByLabel('Denominación', { exact: true }).fill(denominacion);
    await crear.click();
    await expect(page.getByText('Ingrese el subtítulo: de 1 a 3 dígitos.')).toBeVisible();
    await page.getByLabel('Subtítulo', { exact: true }).fill('24');
    await crear.click();
    await expect(page.getByText('Se creó la imputación presupuestaria.')).toBeVisible();
    await page.getByLabel('Buscar por código o denominación').fill(codigo);
    await expect(page).toHaveURL(new RegExp(`q=${codigo}`));
    await expect(fila).toContainText(denominacion);
    await expect(fila).toContainText('Activa');

    // La edita en su ficha.
    await fila.getByRole('link', { name: codigo }).click();
    await expect(page.getByRole('heading', { level: 1, name: denominacion })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeEnabled();
    await page.getByLabel('Denominación', { exact: true }).fill(editada);
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByRole('heading', { level: 1, name: editada })).toBeVisible();

    // La desactiva, con confirmación: deja de ofrecerse al registrar tarjetas.
    await page.getByRole('button', { name: 'Desactivar' }).click();
    const dialogo = page.getByRole('alertdialog');
    await expect(dialogo).toContainText('dejará de ofrecerse al registrar tarjetas');
    await dialogo.getByRole('button', { name: 'Desactivar' }).click();
    await expect(page.getByText('Se desactivó.')).toBeVisible();
    await expect(principal.getByText('Desactivada', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reactivar' })).toBeVisible();

    // El historial muestra los tres cambios, el más reciente primero.
    await page
      .getByRole('navigation', { name: 'Secciones de la ficha' })
      .getByRole('link', { name: 'Historial' })
      .click();
    const historial = page.getByRole('table', { name: `Historial de ${editada}` });
    await expect(historial.getByRole('row')).toHaveCount(4);
    await expect(historial.getByRole('row').nth(1)).toContainText(
      `Desactivó la imputación presupuestaria «${editada}» (${codigo})`,
    );
    await expect(historial.getByRole('row').nth(2)).toContainText(
      `Editó la imputación presupuestaria «${editada}» (${codigo})`,
    );
    await expect(historial.getByRole('row').nth(3)).toContainText(
      `Creó la imputación presupuestaria «${denominacion}» (${codigo})`,
    );
  });
});

test.describe('O.7 C.3 C.4 C.6 pantallas de los catálogos de adquisición', () => {
  test('O.7 C.3 C.4 C.6 los listados y formularios de proveedores, orígenes, imputaciones y cuentas contables se recorren sin desplazar la página de lado', async ({
    page,
  }) => {
    test.skip(!credencialesDePrueba(), MOTIVO_SIN_CREDENCIALES);
    const pantallas = [
      ['/administracion/catalogos/proveedores', 'Proveedores'],
      ['/administracion/catalogos/proveedores/nuevo', 'Nuevo proveedor'],
      ['/administracion/catalogos/origenes', 'Orígenes de adquisición'],
      ['/administracion/catalogos/origenes/nuevo', 'Nuevo origen de adquisición'],
      ['/administracion/catalogos/imputaciones', 'Imputaciones presupuestarias'],
      ['/administracion/catalogos/imputaciones/nuevo', 'Nueva imputación presupuestaria'],
      ['/administracion/catalogos/cuentas-contables', 'Cuentas contables'],
      ['/administracion/catalogos/cuentas-contables/nuevo', 'Nueva cuenta contable'],
    ] as const;
    for (const [ruta, titulo] of pantallas) {
      await page.goto(ruta);
      await expect(
        page.getByRole('heading', { level: 1, name: titulo, exact: true }),
      ).toBeVisible();
      await sinDesbordeHorizontal(page);
    }
  });
});

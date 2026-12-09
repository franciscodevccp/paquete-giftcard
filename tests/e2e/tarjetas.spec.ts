import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

import { digitoVerificador, formatearRut } from '../../src/lib/rut';

import {
  asignarRolDePrueba,
  asignarTarjetaDePrueba,
  correoDePrueba,
  crearAdquisicionDePrueba,
  crearCatalogosDePrueba,
  crearUsuarioDePrueba,
  hayBaseLocal,
  MOTIVO_SIN_BASE_LOCAL,
  prepararCargaDemo,
} from './utilidades/datos';
import { elegir, ingresar, sinDesbordeHorizontal, sufijoDePrueba } from './utilidades/plataforma';
import { credencialesDePrueba, MOTIVO_SIN_CREDENCIALES, SIN_SESION } from './utilidades/sesion';

/**
 * Registro individual de tarjetas y sus catálogos (T2.1: C.1, C.3 a C.7), estados e historial de
 * movimientos de la tarjeta (T2.2: C.8, C.9, L.4), carga masiva (T2.3: C.2, L.5), y listado y
 * ficha (T2.4: A.2, C.5, C.8, C.9). El registro, la carga, la edición y los cambios de estado los
 * hace una cuenta propia de la prueba con el rol «Gestión nacional»; los catálogos, la cuenta del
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
    // Al registrarla, se abre su ficha.
    await page.waitForURL(/\/tarjetas\/[0-9a-f-]+$/);
    await expect(page.getByRole('heading', { level: 1, name: `E2E-${sufijo}` })).toBeVisible();
    await expect(page.getByText(`Se registró la tarjeta E2E-${sufijo}.`)).toBeVisible();

    // C.7 El mismo identificador, con otras mayúsculas y espacios, se rechaza junto al campo.
    await page.goto('/tarjetas/nueva');
    await expect(registrar).toBeEnabled();
    await identificador.fill(`E2E - ${sufijo.toLowerCase()}`);
    await elegir(page, 'Proveedor', `Proveedor de prueba ${sufijo} · ${rut.correcto}`);
    await elegir(page, 'Origen de la adquisición', `Orden de compra OC${sufijo}`);
    await page.getByLabel('Monto asignado').fill('50.000');
    await elegir(page, 'Imputación presupuestaria', imputacion);
    await elegir(page, 'Cuenta contable', cuenta);
    await page.getByLabel('Fecha de adquisición').fill('2026-11-30');
    await registrar.click();
    await expect(
      page.getByText(
        `Ya existe una tarjeta con el identificador E2E-${sufijo}. Revise el número: no se aceptan repetidos, aunque cambien las mayúsculas o los espacios.`,
      ),
    ).toBeVisible();
  });
});

test.describe('C.8 C.9 estados e historial de movimientos de la tarjeta', () => {
  test.use({ storageState: SIN_SESION });

  test('C.8 C.9 L.4 bloquea, desbloquea y anula una tarjeta desde su ficha, y cada cambio queda en su historial de movimientos y en su historial', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    // Recorrido largo: registra la tarjeta y la cambia tres veces. Con `pnpm dev`, el primer perfil
    // además espera que se compilen la ficha y sus diálogos.
    test.slow();
    const sufijo = sufijoDePrueba(informacion.project.name);
    const correo = correoDePrueba('estados-de-tarjetas', informacion.project.name);
    crearUsuarioDePrueba(correo, CLAVE);
    asignarRolDePrueba(correo, 'Gestión nacional');
    const { imputacion, cuenta } = crearCatalogosDePrueba(sufijo);
    const { proveedor, origen } = crearAdquisicionDePrueba(sufijo);
    const identificador = `E2E-${sufijo}`;
    const principal = page.getByRole('main');
    const boton = (nombre: string) => page.getByRole('button', { name: nombre, exact: true });

    // Registra la tarjeta: se abre su ficha.
    await ingresar(page, correo, CLAVE);
    await page.goto('/tarjetas/nueva');
    const registrar = page.getByRole('button', { name: 'Registrar tarjeta' });
    await expect(registrar).toBeEnabled();
    await page.getByLabel('Identificador de la tarjeta').fill(identificador);
    await elegir(page, 'Proveedor', proveedor);
    await elegir(page, 'Origen de la adquisición', origen);
    await page.getByLabel('Monto asignado').fill('75.000');
    await elegir(page, 'Imputación presupuestaria', imputacion);
    await elegir(page, 'Cuenta contable', cuenta);
    await page.getByLabel('Fecha de adquisición').fill('2026-11-30');
    await registrar.click();
    await page.waitForURL(/\/tarjetas\/[0-9a-f-]+$/);
    await expect(page.getByRole('heading', { level: 1, name: identificador })).toBeVisible();

    // C.9 El historial de movimientos de la ficha muestra el registro.
    await page
      .getByRole('navigation', { name: 'Secciones de la ficha' })
      .getByRole('link', { name: 'Historial de movimientos' })
      .click();
    await page.waitForURL(/\/tarjetas\/[0-9a-f-]+\/movimientos$/);
    const movimientos = page.getByRole('table', {
      name: `Historial de movimientos de ${identificador}`,
    });
    await expect(movimientos.getByRole('row')).toHaveCount(2);
    await expect(movimientos.getByRole('row').nth(1)).toContainText('Registro');
    await expect(movimientos.getByRole('row').nth(1)).toContainText('$75.000');
    await expect(boton('Desbloquear')).toHaveCount(0);
    await sinDesbordeHorizontal(page);

    // C.8 Bloquear exige un motivo del catálogo; el subestado es opcional (L.4).
    await boton('Bloquear').click();
    const dialogoDeBloqueo = page.getByRole('dialog', {
      name: `Bloquear la tarjeta ${identificador}`,
    });
    const bloquear = dialogoDeBloqueo.getByRole('button', { name: 'Bloquear tarjeta' });
    await expect(bloquear).toBeEnabled();
    await bloquear.click();
    await expect(dialogoDeBloqueo.getByText('Elija el motivo del bloqueo.')).toBeVisible();
    await elegir(page, 'Motivo', 'Robo');
    await elegir(page, 'Subestado (opcional)', 'Robada');
    await bloquear.click();
    await expect(dialogoDeBloqueo).toBeHidden();
    await expect(page.getByText(`Se bloqueó la tarjeta ${identificador}.`)).toBeVisible();
    await expect(principal.getByText('Subestado: Robada')).toBeVisible();
    await expect(movimientos.getByRole('row')).toHaveCount(3);
    await expect(movimientos.getByRole('row').nth(2)).toContainText('Cambio de estado');
    await expect(movimientos.getByRole('row').nth(2)).toContainText('Robo');
    await expect(boton('Bloquear')).toHaveCount(0);

    // C.8 Desbloquear vuelve al estado que tenía, con un motivo escrito.
    await boton('Desbloquear').click();
    const dialogoDeDesbloqueo = page.getByRole('dialog', {
      name: `Desbloquear la tarjeta ${identificador}`,
    });
    await expect(dialogoDeDesbloqueo).toContainText('La tarjeta vuelve a «Disponible»');
    const desbloquear = dialogoDeDesbloqueo.getByRole('button', { name: 'Desbloquear tarjeta' });
    await expect(desbloquear).toBeEnabled();
    await dialogoDeDesbloqueo
      .getByLabel('Motivo', { exact: true })
      .fill('Se recuperó en la oficina regional.');
    await desbloquear.click();
    await expect(dialogoDeDesbloqueo).toBeHidden();
    await expect(page.getByText(`Se desbloqueó la tarjeta ${identificador}.`)).toBeVisible();
    await expect(movimientos.getByRole('row')).toHaveCount(4);
    await expect(movimientos.getByRole('row').nth(3)).toContainText(
      'Se recuperó en la oficina regional.',
    );
    await expect(principal.getByText('Subestado: Robada')).toHaveCount(0);

    // C.8 Anular: con «Otro», el detalle es obligatorio. Anulada es un estado final.
    await boton('Anular').click();
    const dialogoDeAnulacion = page.getByRole('dialog', {
      name: `Anular la tarjeta ${identificador}`,
    });
    await expect(dialogoDeAnulacion).toContainText('No se puede deshacer.');
    const anular = dialogoDeAnulacion.getByRole('button', { name: 'Anular tarjeta' });
    await expect(anular).toBeEnabled();
    await elegir(page, 'Motivo', 'Otro');
    await anular.click();
    await expect(
      dialogoDeAnulacion.getByText('Con el motivo «Otro», escriba el detalle.'),
    ).toBeVisible();
    await dialogoDeAnulacion
      .getByLabel('Detalle', { exact: true })
      .fill('La tarjeta llegó sin saldo desde el emisor.');
    await anular.click();
    await expect(dialogoDeAnulacion).toBeHidden();
    await expect(page.getByText(`Se anuló la tarjeta ${identificador}.`)).toBeVisible();
    await expect(movimientos.getByRole('row')).toHaveCount(5);
    await expect(movimientos.getByRole('row').nth(4)).toContainText(
      'La tarjeta llegó sin saldo desde el emisor.',
    );
    for (const accion of ['Bloquear', 'Desbloquear', 'Anular', 'Cambiar subestado']) {
      await expect(boton(accion)).toHaveCount(0);
    }
    await sinDesbordeHorizontal(page);

    // La pestaña «Historial» muestra los eventos de la bitácora, el más reciente primero.
    await page
      .getByRole('navigation', { name: 'Secciones de la ficha' })
      .getByRole('link', { name: 'Historial', exact: true })
      .click();
    const historial = page.getByRole('table', { name: `Historial de ${identificador}` });
    await expect(historial.getByRole('row')).toHaveCount(5);
    await expect(historial.getByRole('row').nth(1)).toContainText(
      `Anuló la tarjeta ${identificador}`,
    );
    await expect(historial.getByRole('row').nth(4)).toContainText(
      `Registró la tarjeta ${identificador}`,
    );
    await sinDesbordeHorizontal(page);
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

    // La edita en su ficha. La primera vez, el servidor de desarrollo compila la ficha y puede
    // tardar más que una comprobación: se espera su dirección.
    await fila.getByRole('link', { name: codigo }).click();
    await page.waitForURL(/\/administracion\/catalogos\/imputaciones\/[0-9a-f-]+$/);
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
    await page.waitForURL((url) => url.pathname.endsWith('/historial'));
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

/** Encabezados de la plantilla de la carga masiva. */
const ENCABEZADOS_DE_LA_CARGA = [
  'Identificador',
  'RUT del proveedor',
  'Tipo de origen',
  'Número de origen',
  'Monto',
  'Código de imputación',
  'Código de cuenta contable',
  'Fecha de adquisición',
  'Fecha de vencimiento',
  'Código de unidad',
].join(';');

test.describe('C.2 carga masiva de tarjetas', () => {
  test.use({ storageState: SIN_SESION });

  test('C.2 L.5 descarga la plantilla, muestra los cinco errores del archivo C-02 sin cargarlo, carga un archivo correcto como lote y lo anula', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    test.slow();
    const sufijo = sufijoDePrueba(informacion.project.name);
    const correo = correoDePrueba('carga-de-tarjetas', informacion.project.name);
    crearUsuarioDePrueba(correo, CLAVE);
    asignarRolDePrueba(correo, 'Gestión nacional');
    prepararCargaDemo();
    const principal = page.getByRole('main');
    const archivo = page.getByLabel('Archivo', { exact: true });
    const revisar = page.getByRole('button', { name: 'Revisar archivo' });

    await ingresar(page, correo, CLAVE);
    await page.goto('/tarjetas/carga-masiva');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Carga masiva de tarjetas' }),
    ).toBeVisible();
    await sinDesbordeHorizontal(page);

    // RN-19 La plantilla se descarga desde la misma pantalla.
    const descarga = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Descargar plantilla' }).click();
    const plantilla = await descarga;
    expect(plantilla.suggestedFilename()).toBe('plantilla-carga-de-tarjetas.xlsx');
    // Un .xlsx es un ZIP: empieza con «PK».
    expect(
      readFileSync(await plantilla.path())
        .subarray(0, 2)
        .toString('latin1'),
    ).toBe('PK');

    // RN-21 El archivo C-02 muestra sus cinco errores, cada uno en su fila, y no se puede cargar.
    await expect(revisar).toBeEnabled();
    await archivo.setInputFiles('tests/datos/cargas/carga-demo-con-errores.csv');
    await revisar.click();
    await expect(
      principal.getByText('8 filas: 3 listas para cargar y 5 con errores.'),
    ).toBeVisible();
    const vistaPrevia = principal.getByRole('table').filter({ hasText: 'Resultado' });
    for (const [fila, error] of [
      ['4', 'Identificador: se repite en el archivo: ya está en la fila 3.'],
      ['5', 'Identificador: ya existe una tarjeta con este identificador.'],
      ['6', 'RUT del proveedor: no hay un proveedor con ese RUT.'],
      ['7', 'Monto: escriba el monto en pesos, sin decimales: por ejemplo 50000 o 50.000.'],
      ['8', 'Fecha de vencimiento: no puede ser anterior a la de adquisición.'],
    ] as const) {
      await expect(
        vistaPrevia
          .getByRole('row')
          .filter({ has: page.getByRole('cell', { name: fila, exact: true }) }),
      ).toContainText(error);
    }
    await expect(page.getByRole('button', { name: /^Cargar \d/ })).toHaveCount(0);
    await sinDesbordeHorizontal(page);

    // RN-22 Un archivo sin errores se carga completo y queda como un lote.
    const nombre = `carga-e2e-${sufijo.toLowerCase()}.csv`;
    const fila = (numero: number) =>
      `E2E-${sufijo}-${numero};76.543.210-3;Orden de compra;OC-DEMO-2026-01;50.000;24-01-008;5310201;02-11-2026;31-12-2028;R08`;
    await archivo.setInputFiles({
      name: nombre,
      mimeType: 'text/csv',
      buffer: Buffer.from(`${[ENCABEZADOS_DE_LA_CARGA, fila(1), fila(2)].join('\r\n')}\r\n`),
    });
    await revisar.click();
    await expect(
      principal.getByText('2 filas: 2 listas para cargar y 0 con errores.'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Cargar 2 tarjetas' }).click();
    await expect(principal.getByRole('status')).toContainText(
      'Se cargaron 2 tarjetas. El archivo quedó guardado con su lote.',
    );

    // El lote aparece en el listado sin recargar la página, confirmado, y se encuentra por su
    // archivo. Esperarlo antes de buscar evita que la búsqueda corra mientras la página se lee.
    const lote = page
      .getByRole('table', { name: 'Lotes de carga' })
      .getByRole('row')
      .filter({ hasText: nombre });
    await expect(lote).toContainText('Confirmado');
    await page.getByLabel('Buscar por archivo').fill(nombre);
    await expect(page).toHaveURL(/q=carga-e2e/);
    await expect(lote).toContainText('Confirmado');
    await expect(lote).toContainText('R08 · Dirección Regional del Biobío');

    // RN-24 Se anula completo, con un motivo del catálogo.
    await lote.getByRole('button', { name: 'Anular lote' }).click();
    const dialogo = page.getByRole('dialog', { name: `Anular el lote ${nombre}` });
    await expect(dialogo).toContainText('No se puede deshacer.');
    const anular = dialogo.getByRole('button', { name: 'Anular lote' });
    await expect(anular).toBeEnabled();
    await elegir(page, 'Motivo', 'Error de registro');
    await anular.click();
    await expect(dialogo).toBeHidden();
    await expect(page.getByText(`Se anuló el lote ${nombre} y sus 2 tarjetas.`)).toBeVisible();
    await expect(lote).toContainText('Anulado');
    await expect(lote.getByRole('button', { name: 'Anular lote' })).toHaveCount(0);
    await sinDesbordeHorizontal(page);

    // C.8 «Ver tarjetas» abre el listado con las tarjetas del lote, ya anuladas.
    await lote.getByRole('link', { name: 'Ver tarjetas' }).click();
    await expect(principal.getByRole('status')).toContainText(`Tarjetas del lote «${nombre}»`);
    const tarjetasDelLote = page.getByRole('table', { name: 'Tarjetas' }).getByRole('row');
    await expect(tarjetasDelLote).toHaveCount(3);
    await expect(tarjetasDelLote.nth(1)).toContainText(`E2E-${sufijo}-1`);
    await expect(tarjetasDelLote.nth(1)).toContainText('Anulada');
    await expect(tarjetasDelLote.nth(2)).toContainText(`E2E-${sufijo}-2`);
    await sinDesbordeHorizontal(page);
  });
});

test.describe('A.2 C.5 C.8 C.9 listado y ficha de la tarjeta', () => {
  test.use({ storageState: SIN_SESION });

  test('A.2 C.5 C.8 C.9 la encuentra en el listado, la edita antes de asignarla, le ajusta el monto después y muestra cada paso en su trazabilidad', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    // Recorrido largo por el listado, la ficha y sus pestañas.
    test.slow();
    const sufijo = sufijoDePrueba(informacion.project.name);
    const correo = correoDePrueba('listado-de-tarjetas', informacion.project.name);
    crearUsuarioDePrueba(correo, CLAVE);
    asignarRolDePrueba(correo, 'Gestión nacional');
    const { imputacion, cuenta } = crearCatalogosDePrueba(sufijo);
    const { proveedor, origen } = crearAdquisicionDePrueba(sufijo);
    const identificador = `E2E-${sufijo}`;
    const motivo = 'La resolución exenta 123 rebajó el monto de la tarjeta.';
    const principal = page.getByRole('main');
    const ficha = page.getByRole('heading', { level: 1, name: identificador });
    const montoYSaldo = principal.getByRole('region', { name: 'Monto y saldo' });
    // Abre una pestaña de la ficha y espera su dirección: la primera vez, el servidor de desarrollo
    // compila la pantalla y puede tardar más que el plazo de una comprobación.
    const abrirSeccion = async (nombre: string, ruta: string) => {
      await page
        .getByRole('navigation', { name: 'Secciones de la ficha' })
        .getByRole('link', { name: nombre, exact: true })
        .click();
      await page.waitForURL((url) => url.pathname === `${enlaceDeLaFicha}${ruta}`);
    };

    // El listado ofrece registrar una tarjeta; al registrarla, se abre su ficha en «Resumen».
    await ingresar(page, correo, CLAVE);
    await page.goto('/tarjetas');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Tarjetas', exact: true }),
    ).toBeVisible();
    await sinDesbordeHorizontal(page);
    await principal.getByRole('link', { name: 'Registrar tarjeta' }).click();
    await page.waitForURL((url) => url.pathname === '/tarjetas/nueva');
    const registrar = page.getByRole('button', { name: 'Registrar tarjeta' });
    await expect(registrar).toBeEnabled();
    await page.getByLabel('Identificador de la tarjeta').fill(identificador);
    await elegir(page, 'Proveedor', proveedor);
    await elegir(page, 'Origen de la adquisición', origen);
    await page.getByLabel('Monto asignado').fill('75.000');
    await elegir(page, 'Imputación presupuestaria', imputacion);
    await elegir(page, 'Cuenta contable', cuenta);
    await page.getByLabel('Fecha de adquisición').fill('2026-11-30');
    await registrar.click();
    await page.waitForURL(/\/tarjetas\/[0-9a-f-]+$/);
    const enlaceDeLaFicha = new URL(page.url()).pathname;
    await expect(ficha).toBeVisible();
    await expect(principal.getByRole('region', { name: 'Adquisición' })).toContainText(proveedor);
    await expect(principal.getByRole('region', { name: 'Adquisición' })).toContainText(origen);
    await expect(montoYSaldo).toContainText('$75.000');
    await expect(principal.getByRole('region', { name: 'Custodia' })).toContainText(
      'NAC · Dirección Nacional',
    );
    await sinDesbordeHorizontal(page);

    // C.5 Antes de la primera asignación, «Editar» corrige los datos del registro.
    await principal.getByRole('link', { name: 'Editar', exact: true }).click();
    await page.waitForURL((url) => url.pathname === `${enlaceDeLaFicha}/editar`);
    await expect(
      page.getByRole('heading', { level: 1, name: `Editar la tarjeta ${identificador}` }),
    ).toBeVisible();
    const guardar = page.getByRole('button', { name: 'Guardar cambios' });
    await expect(guardar).toBeEnabled();
    await expect(page.getByLabel('Monto asignado')).toHaveValue('75000');
    await sinDesbordeHorizontal(page);
    await page.getByLabel('Monto asignado').fill('80.000');
    await guardar.click();
    await page.waitForURL((url) => url.pathname === enlaceDeLaFicha);
    await expect(
      page.getByText(`Se guardaron los cambios de la tarjeta ${identificador}.`),
    ).toBeVisible();
    await expect(montoYSaldo).toContainText('$80.000');

    // C.8 El listado la encuentra por su identificador, con su monto, su saldo, su estado y su
    // custodia, y la exporta a Excel.
    await page.getByRole('link', { name: 'Volver a Tarjetas' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Tarjetas', exact: true }),
    ).toBeVisible();
    await page.getByLabel('Buscar por identificador').fill(identificador.toLowerCase());
    await expect(page).toHaveURL(new RegExp(`q=${identificador.toLowerCase()}`));
    const filas = page.getByRole('table', { name: 'Tarjetas' }).getByRole('row');
    await expect(filas).toHaveCount(2);
    await expect(filas.nth(1)).toContainText(identificador);
    await expect(filas.nth(1)).toContainText('$80.000');
    await expect(filas.nth(1)).toContainText('Disponible');
    await expect(filas.nth(1)).toContainText('NAC · Dirección Nacional');
    await sinDesbordeHorizontal(page);
    const descarga = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Exportar a Excel' }).click();
    const archivo = await descarga;
    expect(archivo.suggestedFilename()).toMatch(/^tarjetas-\d{4}-\d{2}-\d{2}-\d{4}\.xlsx$/);
    // Un .xlsx es un ZIP: empieza con «PK».
    expect(
      readFileSync(await archivo.path())
        .subarray(0, 2)
        .toString('latin1'),
    ).toBe('PK');

    // RN-16 Después de la primera asignación, «Editar» ya no se ofrece y el monto cambia con
    // «Ajustar monto», que exige un motivo. La asignación se prepara con el servicio de la
    // plataforma: su asistente tiene su propia prueba (asignaciones.spec.ts).
    asignarTarjetaDePrueba(identificador, correo);
    await filas.nth(1).getByRole('link', { name: identificador }).click();
    await expect(ficha).toBeVisible();
    await expect(principal.getByRole('link', { name: 'Editar', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Ajustar monto', exact: true }).click();
    const dialogo = page.getByRole('dialog', {
      name: `Ajustar el monto de la tarjeta ${identificador}`,
    });
    await expect(dialogo).toContainText('El monto asignado hoy es $80.000.');
    const ajustar = dialogo.getByRole('button', { name: 'Ajustar monto' });
    await expect(ajustar).toBeEnabled();
    await dialogo.getByLabel('Monto nuevo', { exact: true }).fill('70.000');
    await ajustar.click();
    await expect(dialogo.getByText('Indique el motivo.')).toBeVisible();
    await dialogo.getByLabel('Motivo', { exact: true }).fill(motivo);
    await ajustar.click();
    await expect(dialogo).toBeHidden();
    await expect(
      page.getByText(`Se ajustó el monto de la tarjeta ${identificador} a $70.000.`),
    ).toBeVisible();
    await expect(montoYSaldo).toContainText('$70.000');

    // A.2 La trazabilidad muestra cada paso con su etapa, su usuario, su fecha y su motivo.
    await abrirSeccion('Trazabilidad', '/trazabilidad');
    const pasos = page
      .getByRole('list', { name: `Línea de tiempo de la tarjeta ${identificador}` })
      .locator(':scope > li');
    await expect(pasos).toHaveCount(4);
    await expect(pasos.nth(0)).toContainText('Adquisición');
    await expect(pasos.nth(0)).toContainText('Registrada en el registro individual.');
    await expect(pasos.nth(0)).toContainText('Persona de prueba');
    await expect(pasos.nth(1)).toContainText('Ajuste de monto');
    await expect(pasos.nth(1)).toContainText('El monto asignado pasó de $75.000 a $80.000.');
    await expect(pasos.nth(2)).toContainText('Asignación');
    await expect(pasos.nth(3)).toContainText('Movimientos de saldo');
    await expect(pasos.nth(3)).toContainText('El monto asignado pasó de $80.000 a $70.000.');
    await expect(pasos.nth(3)).toContainText(`Motivo: ${motivo}`);
    await sinDesbordeHorizontal(page);

    // C.9 El historial de movimientos y el historial de la bitácora registran el ajuste.
    await abrirSeccion('Historial de movimientos', '/movimientos');
    const movimientos = page.getByRole('table', {
      name: `Historial de movimientos de ${identificador}`,
    });
    await expect(movimientos.getByRole('row')).toHaveCount(5);
    await expect(movimientos.getByRole('row').nth(4)).toContainText('Ajuste de monto');
    await expect(movimientos.getByRole('row').nth(4)).toContainText('$70.000');
    await sinDesbordeHorizontal(page);
    await abrirSeccion('Historial', '/historial');
    const historial = page.getByRole('table', { name: `Historial de ${identificador}` });
    await expect(historial.getByRole('row').nth(1)).toContainText(
      `Ajustó el monto de la tarjeta ${identificador} de $80.000 a $70.000`,
    );
    await expect(historial.getByRole('row').nth(2)).toContainText(
      `Asignó la tarjeta ${identificador} con la asignación ASG-`,
    );
    await expect(historial.getByRole('row').nth(3)).toContainText(
      `Editó la tarjeta ${identificador}`,
    );
  });
});

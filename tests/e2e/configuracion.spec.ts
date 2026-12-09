import { expect, test } from '@playwright/test';

import { hayBaseLocal, MOTIVO_SIN_BASE_LOCAL } from './utilidades/datos';
import { sinDesbordeHorizontal, sufijoDePrueba } from './utilidades/plataforma';
import { credencialesDePrueba, MOTIVO_SIN_CREDENCIALES } from './utilidades/sesion';

/**
 * Catálogos, estados y parámetros (T1.7: L.1, L.4, J.12), con la sesión del administrador de la
 * semilla. Un parámetro, un estado y una transición son filas únicas que comparten todos los
 * perfiles: las pruebas que los cambian corren solo en escritorio y con la base del equipo, y al
 * terminar los dejan como estaban. En todos los perfiles se recorren las pantallas sin cambiar nada.
 */
const SOLO_EN_ESCRITORIO = 'Cambia filas que comparten los perfiles: corre solo en escritorio';

const GUARDADO = 'Se guardó el parámetro. El valor nuevo rige desde ahora.';

/** Archivo CSV de carga masiva de unidades con tantas residencias como se pida. */
function archivoDeUnidades(sufijo: string, cantidad: number) {
  const filas = Array.from(
    { length: cantidad },
    (_, indice) =>
      `RFP${indice}-${sufijo},Residencia Familiar de prueba ${indice} ${sufijo},Residencia Familiar,R08`,
  );
  return {
    name: 'unidades.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(`codigo,nombre,tipo,codigo superior\n${filas.join('\n')}\n`, 'utf8'),
  };
}

test.describe('L.1 J.12 parámetros', () => {
  test('L.1 J.12 el administrador cambia un parámetro y el valor nuevo rige desde que se guarda, sin desplegar, y queda en el historial', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    test.skip(informacion.project.name !== 'escritorio', SOLO_EN_ESCRITORIO);
    const sufijo = sufijoDePrueba(informacion.project.name);
    const principal = page.getByRole('main');
    const guardar = page.getByRole('button', { name: 'Guardar valor' });
    const valor = page.getByLabel('Valor', { exact: true });
    const vigente = page
      .getByRole('region', { name: 'Datos del parámetro' })
      .locator('dt:text-is("Valor vigente") + dd');

    // Desde Administración llega a «Filas por carga masiva». Cada vez se espera la dirección: con el
    // equipo cargado, el servidor de desarrollo puede tardar más que una comprobación en compilar.
    await page.goto('/administracion');
    await principal.getByRole('link', { name: /^Parámetros y reglas de negocio/ }).click();
    await page.waitForURL((url) => url.pathname === '/administracion/parametros');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Parámetros y reglas de negocio' }),
    ).toBeVisible();
    await page
      .getByRole('table', { name: 'Parámetros de Carga masiva' })
      .getByRole('link', { name: 'Filas por carga masiva' })
      .click();
    await page.waitForURL(/\/administracion\/parametros\/[0-9a-f-]+$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Filas por carga masiva' }),
    ).toBeVisible();
    const ficha = page.url();

    // Un valor fuera del rango se rechaza junto al campo.
    await expect(guardar).toBeEnabled();
    await valor.fill('6000');
    await guardar.click();
    await expect(page.getByText('Ingrese un valor de 1 a 5.000 filas.')).toBeVisible();

    // Con 2 filas por archivo, la carga masiva rechaza desde ya un archivo de 3.
    await valor.fill('2');
    await guardar.click();
    await expect(page.getByText(GUARDADO)).toBeVisible();
    try {
      await expect(vigente).toHaveText('2 filas');
      await page.goto('/administracion/unidades/carga-masiva');
      await expect(page.getByRole('button', { name: 'Revisar archivo' })).toBeEnabled();
      await page.getByLabel('Archivo', { exact: true }).setInputFiles(archivoDeUnidades(sufijo, 3));
      await page.getByRole('button', { name: 'Revisar archivo' }).click();
      await expect(page.getByText('El archivo tiene 3 filas: el máximo es 2.')).toBeVisible();
    } finally {
      // Vuelve al valor inicial aunque algo falle: las demás pruebas cargan archivos.
      await page.goto(ficha);
      await expect(guardar).toBeEnabled();
      await valor.fill('5.000');
      await guardar.click();
      await expect(page.getByText(GUARDADO)).toBeVisible();
    }

    // El listado muestra el valor inicial.
    await expect(vigente).toHaveText('5.000 filas');
    await principal.getByRole('link', { name: 'Parámetros y reglas de negocio' }).click();
    await page.waitForURL((url) => url.pathname === '/administracion/parametros');
    await expect(
      page
        .getByRole('table', { name: 'Parámetros de Carga masiva' })
        .getByRole('row')
        .filter({ hasText: 'Filas por carga masiva' }),
    ).toContainText('5.000 filas');

    // Los dos cambios quedan en el historial del parámetro, el más reciente primero.
    await page.goto(ficha);
    await page
      .getByRole('navigation', { name: 'Secciones de la ficha' })
      .getByRole('link', { name: 'Historial' })
      .click();
    await page.waitForURL((url) => url.pathname.endsWith('/historial'));
    const historial = page.getByRole('table', { name: 'Historial de Filas por carga masiva' });
    await expect(historial.getByRole('row').nth(1)).toContainText(
      'Cambió el parámetro «Filas por carga masiva» de 2 filas a 5.000 filas',
    );
    await expect(historial.getByRole('row').nth(2)).toContainText(/a 2 filas/);
    await expect(historial.getByRole('row').nth(1)).toContainText('Correcto');
  });
});

test.describe('L.4 J.12 catálogos', () => {
  test('L.4 J.12 el administrador agrega un valor a un catálogo, lo edita y lo desactiva; el valor se conserva y su historial muestra cada cambio', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    test.skip(informacion.project.name !== 'escritorio', SOLO_EN_ESCRITORIO);
    const sufijo = sufijoDePrueba(informacion.project.name);
    const codigo = `PRUEBA-${sufijo}`;
    const nombre = `Gasto de prueba ${sufijo}`;
    const nombreNuevo = `Gasto de prueba editado ${sufijo}`;
    const principal = page.getByRole('main');
    const valores = page.getByRole('table', { name: 'Valores de Categorías de gasto' });
    const filaDelValor = valores.getByRole('row').filter({ hasText: codigo });

    await page.goto('/administracion');
    await principal.getByRole('link', { name: /^Catálogos/ }).click();
    await page.waitForURL((url) => url.pathname === '/administracion/catalogos');
    await expect(page.getByRole('heading', { level: 1, name: 'Catálogos' })).toBeVisible();
    await page
      .getByRole('table', { name: 'Catálogos' })
      .getByRole('link', { name: 'Categorías de gasto' })
      .click();
    await page.waitForURL(/\/administracion\/catalogos\/[0-9a-f-]+$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Categorías de gasto' }),
    ).toBeVisible();
    const catalogo = new URL(page.url()).pathname;

    // Agrega el valor: el código se guarda en mayúsculas.
    await principal.getByRole('link', { name: 'Agregar valor' }).click();
    await page.waitForURL((url) => url.pathname === `${catalogo}/nuevo`);
    await expect(page.getByRole('heading', { level: 1, name: 'Nuevo valor' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Agregar valor' })).toBeEnabled();
    await page.getByLabel('Código', { exact: true }).fill(codigo.toLowerCase());
    await page.getByLabel('Nombre', { exact: true }).fill(nombre);
    await page.getByRole('button', { name: 'Agregar valor' }).click();
    await expect(page.getByText('Se agregó el valor al catálogo.')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${catalogo}$`));
    await page.getByLabel('Buscar por código o nombre').fill(sufijo);
    await expect(page).toHaveURL(new RegExp(`q=${sufijo}`));
    await expect(filaDelValor).toContainText(nombre);
    await expect(filaDelValor).toContainText('Activo');

    // Lo edita en su ficha.
    await filaDelValor.getByRole('link', { name: codigo }).click();
    await page.waitForURL(/\/administracion\/catalogos\/valores\/[0-9a-f-]+$/);
    await expect(page.getByRole('heading', { level: 1, name: nombre })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeEnabled();
    await page.getByLabel('Nombre', { exact: true }).fill(nombreNuevo);
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByText('Se guardaron los cambios.')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: nombreNuevo })).toBeVisible();

    // Lo desactiva, con confirmación: deja de ofrecerse y se puede reactivar.
    await page.getByRole('button', { name: 'Desactivar' }).click();
    const dialogo = page.getByRole('alertdialog');
    await expect(dialogo).toContainText(
      `«${nombreNuevo}» dejará de ofrecerse en los registros nuevos.`,
    );
    await dialogo.getByRole('button', { name: 'Desactivar' }).click();
    await expect(page.getByText('Se desactivó el valor.')).toBeVisible();
    await expect(principal.getByText('Desactivado', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reactivar' })).toBeVisible();

    // Sigue en el catálogo, entre los desactivados.
    await page.goto(`${catalogo}?q=${sufijo}&estado=activos`);
    await expect(principal.getByText('No hay valores', { exact: true })).toBeVisible();
    await page.goto(`${catalogo}?q=${sufijo}&estado=desactivados`);
    await expect(filaDelValor).toContainText(nombreNuevo);
    await expect(filaDelValor).toContainText('Desactivado');

    // El historial de la ficha muestra los tres cambios, el más reciente primero.
    await filaDelValor.getByRole('link', { name: codigo }).click();
    await page
      .getByRole('navigation', { name: 'Secciones de la ficha' })
      .getByRole('link', { name: 'Historial' })
      .click();
    const historial = page.getByRole('table', { name: `Historial de ${nombreNuevo}` });
    await expect(historial.getByRole('row')).toHaveCount(4);
    await expect(historial.getByRole('row').nth(1)).toContainText(
      `Desactivó el valor «${nombreNuevo}» del catálogo «Categorías de gasto»`,
    );
    await expect(historial.getByRole('row').nth(2)).toContainText(
      `Editó el valor «${nombreNuevo}» del catálogo «Categorías de gasto»`,
    );
    await expect(historial.getByRole('row').nth(3)).toContainText(
      `Agregó el valor «${nombre}» al catálogo «Categorías de gasto»`,
    );
  });
});

test.describe('L.4 estados y transiciones', () => {
  test('L.4 el administrador cambia la descripción de un estado y una transición de la tarjeta, y cada cambio queda en el historial', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    test.skip(informacion.project.name !== 'escritorio', SOLO_EN_ESCRITORIO);
    const sufijo = sufijoDePrueba(informacion.project.name);
    const principal = page.getByRole('main');
    const estadosDeTarjeta = page.getByRole('table', { name: 'Estados de Tarjeta' });
    const enlaceDeDisponible = page.getByRole('link', { name: 'Disponible', exact: true });
    const descripcion = page.getByLabel('Descripción', { exact: true });
    const guardarEstado = page.getByRole('button', { name: 'Guardar cambios' });
    const nueva = `Registrada y en custodia de una unidad, sin asignar (prueba ${sufijo}).`;

    // Cambia la descripción de «Disponible», y la lista de estados la muestra.
    await page.goto('/administracion');
    await principal.getByRole('link', { name: /^Estados/ }).click();
    await page.waitForURL((url) => url.pathname === '/administracion/estados');
    await expect(page.getByRole('heading', { level: 1, name: 'Estados' })).toBeVisible();
    await estadosDeTarjeta.getByRole('link', { name: 'Disponible', exact: true }).click();
    await page.waitForURL(/\/administracion\/estados\/[0-9a-f-]+$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Disponible' })).toBeVisible();
    const ficha = page.url();
    await expect(guardarEstado).toBeEnabled();
    const original = await descripcion.inputValue();
    await descripcion.fill(nueva);
    await guardarEstado.click();
    await expect(page.getByText('Se guardaron los cambios del estado.')).toBeVisible();
    try {
      await principal.getByRole('link', { name: 'Estados', exact: true }).click();
      await expect(
        estadosDeTarjeta.getByRole('row').filter({ has: enlaceDeDisponible }),
      ).toContainText(nueva);
    } finally {
      // Vuelve a la descripción que tenía aunque algo falle.
      await page.goto(ficha);
      await expect(guardarEstado).toBeEnabled();
      await descripcion.fill(original);
      await guardarEstado.click();
      await expect(page.getByText('Se guardaron los cambios del estado.')).toBeVisible();
    }

    // El historial guarda los dos valores.
    await page
      .getByRole('navigation', { name: 'Secciones de la ficha' })
      .getByRole('link', { name: 'Historial' })
      .click();
    // La primera vez, el servidor de desarrollo puede tardar más que una comprobación en compilarla.
    await page.waitForURL((url) => url.pathname.endsWith('/historial'));
    const historial = page.getByRole('table', { name: 'Historial de Disponible' });
    await expect(historial.getByRole('row').nth(1)).toContainText(
      'Editó el estado de tarjeta «Disponible»',
    );
    await historial.getByRole('row').nth(1).getByRole('link').click();
    const descripcionCambiada = page
      .getByRole('table', { name: 'Valores anteriores y nuevos' })
      .getByRole('row')
      .filter({ hasText: 'Descripción' });
    await expect(descripcionCambiada.getByRole('cell').nth(1)).toHaveText(nueva);
    await expect(descripcionCambiada.getByRole('cell').nth(2)).toHaveText(original);

    // En las transiciones, las automáticas no se editan y toda manual exige motivo, que no se edita.
    await page.goto('/administracion/estados');
    await principal.getByRole('link', { name: 'Transiciones de la tarjeta' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Transiciones de la tarjeta' }),
    ).toBeVisible();
    const guardarTransiciones = page.getByRole('button', { name: 'Guardar transiciones' });
    await expect(guardarTransiciones).toBeEnabled();
    const transiciones = page.getByRole('table', { name: 'Transiciones de la tarjeta' });
    const filaDe = (nombre: string) =>
      transiciones.getByRole('row').filter({ has: page.getByLabel(`Habilitada: ${nombre}`) });
    await expect(page.getByLabel('Habilitada: RN-07, de Disponible a Vencida')).toBeDisabled();
    await expect(filaDe('RN-07, de Disponible a Vencida')).toContainText(
      'Lo registra la plataforma',
    );
    for (const manual of ['RN-02, de Disponible a Asignada', 'RN-03, de Disponible a Anulada']) {
      await expect(filaDe(manual)).toContainText('Obligatorio');
    }
    await expect(transiciones.getByRole('checkbox', { name: /^Exige motivo/ })).toHaveCount(0);

    // Deshabilita la anulación de una tarjeta bloqueada; el cambio sigue ahí al volver a la página.
    const habilitada = page.getByLabel('Habilitada: RN-06, de Bloqueada a Anulada');
    const guardada = page.getByText('Se guardó el cambio de 1 transición.');
    const estaba = await habilitada.isChecked();
    await habilitada.setChecked(!estaba);
    await guardarTransiciones.click();
    await expect(guardada).toBeVisible();
    try {
      await page.reload();
      await expect(habilitada).toBeChecked({ checked: !estaba });
    } finally {
      // La deja como estaba aunque algo falle. La página nueva no tiene el aviso anterior.
      await page.goto('/administracion/estados/transiciones');
      await expect(guardarTransiciones).toBeEnabled();
      await habilitada.setChecked(estaba);
      await guardarTransiciones.click();
      await expect(guardada).toBeVisible();
    }

    // El historial muestra los dos cambios.
    await principal.getByRole('navigation').getByRole('link', { name: 'Historial' }).click();
    const historialDeTransiciones = page.getByRole('table', {
      name: 'Historial de Transiciones de la tarjeta',
    });
    for (const fila of [1, 2]) {
      await expect(historialDeTransiciones.getByRole('row').nth(fila)).toContainText(
        'Editó la transición de la tarjeta RN-06, de «Bloqueada» a «Anulada»',
      );
    }
  });
});

test.describe('O.7 L.1 L.4 pantallas de configuración', () => {
  test('O.7 L.1 L.4 las pantallas de catálogos, estados y parámetros se recorren sin desplazar la página de lado', async ({
    page,
  }) => {
    test.skip(!credencialesDePrueba(), MOTIVO_SIN_CREDENCIALES);
    const principal = page.getByRole('main');
    // La primera vez, el servidor de desarrollo compila cada pantalla: su título se espera con el
    // plazo de una navegación, no con el de una comprobación.
    const ver = async (titulo: string) => {
      await expect(page.getByRole('heading', { level: 1, name: titulo })).toBeVisible({
        timeout: 30_000,
      });
      await sinDesbordeHorizontal(page);
    };

    // Un catálogo y un valor que usa la plataforma: se renombra, pero no se desactiva.
    await page.goto('/administracion');
    await principal.getByRole('link', { name: /^Catálogos/ }).click();
    await ver('Catálogos');
    await page
      .getByRole('table', { name: 'Catálogos' })
      .getByRole('link', { name: 'Tipos de documento' })
      .click();
    await ver('Tipos de documento');
    await page
      .getByRole('table', { name: 'Valores de Tipos de documento' })
      .getByRole('link', { name: 'ACTA', exact: true })
      .click();
    await ver('Acta');
    await expect(
      principal.getByText('La plataforma usa este valor: se puede renombrar, pero no desactivar.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Desactivar' })).toHaveCount(0);

    // Los estados de cada entidad y las transiciones de la tarjeta.
    await page.goto('/administracion');
    await principal.getByRole('link', { name: /^Estados/ }).click();
    await ver('Estados');
    await page
      .getByRole('table', { name: 'Estados de Rendición' })
      .getByRole('link', { name: 'Observada', exact: true })
      .click();
    await ver('Observada');
    await page.goto('/administracion/estados/transiciones');
    await ver('Transiciones de la tarjeta');
    await expect(page.getByRole('button', { name: 'Guardar transiciones' })).toBeVisible();

    // Un parámetro que se cambia y uno que solo se muestra.
    await page.goto('/administracion');
    await principal.getByRole('link', { name: /^Parámetros y reglas de negocio/ }).click();
    await ver('Parámetros y reglas de negocio');
    await page
      .getByRole('table', { name: 'Parámetros de Soporte' })
      .getByRole('link', { name: 'Inicio del horario de soporte' })
      .click();
    await ver('Inicio del horario de soporte');
    await expect(page.getByLabel('Valor', { exact: true })).toBeVisible();
    await page.goBack();
    await page
      .getByRole('table', { name: 'Parámetros de Beneficiarios' })
      .getByRole('link', { name: 'Datos del beneficiario' })
      .click();
    await ver('Datos del beneficiario');
    await expect(
      principal.getByText('Este parámetro se muestra, pero no se cambia desde la plataforma.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Guardar valor' })).toHaveCount(0);
  });
});

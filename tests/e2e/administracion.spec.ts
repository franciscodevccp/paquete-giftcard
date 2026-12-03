import { expect, test } from '@playwright/test';

import {
  correoDePrueba,
  crearUsuarioDePrueba,
  hayBaseLocal,
  MOTIVO_SIN_BASE_LOCAL,
} from './utilidades/datos';
import { elegir, ingresar, menuPrincipal, sufijoDePrueba } from './utilidades/plataforma';
import { SIN_SESION } from './utilidades/sesion';

/**
 * Administración (T1.3, T1.4 y T1.5). El administrador de la semilla tiene el rol «Administrador de
 * plataforma» con alcance nacional. Estas pruebas crean datos, así que corren solo con la base del
 * equipo: contra la DEMO se omiten.
 */
const PANTALLAS = [
  '/administracion',
  '/administracion/usuarios',
  '/administracion/usuarios/nuevo',
  '/administracion/usuarios/carga-masiva',
  '/administracion/roles',
  '/administracion/roles/nuevo',
  '/administracion/unidades',
  '/administracion/unidades/nueva',
  '/administracion/unidades/carga-masiva',
  '/administracion/centros-responsabilidad',
  '/administracion/centros-responsabilidad/nuevo',
  '/administracion/catalogos',
  '/administracion/estados',
  '/administracion/estados/transiciones',
  '/administracion/estados/transiciones/historial',
  '/administracion/parametros',
];

const CLAVE = 'clave-de-prueba-larga';

const BIOBIO = 'R08 · Dirección Regional del Biobío';

test.describe('J.9 L.5 administración de unidades', () => {
  test('J.9 L.5 el administrador crea una residencia, la ve en el árbol y carga otra desde un archivo', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    const sufijo = sufijoDePrueba(informacion.project.name);
    const creada = { codigo: `RF-${sufijo}`, nombre: `Residencia Familiar Los Aromos ${sufijo}` };
    const cargada = {
      codigo: `RFC-${sufijo}`,
      nombre: `Residencia Familiar Las Gaviotas ${sufijo}`,
    };
    const principal = page.getByRole('main');
    const unidades = page.getByRole('table', { name: 'Unidades organizacionales' });

    await page.goto('/administracion');
    for (const seccion of ['Usuarios', 'Perfiles y roles', 'Centros de responsabilidad']) {
      await expect(principal.getByRole('link', { name: new RegExp(`^${seccion}`) })).toBeVisible();
    }
    await principal.getByRole('link', { name: /^Unidades organizacionales/ }).click();
    await principal.getByRole('link', { name: 'Nueva unidad' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Nueva unidad' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Crear unidad' })).toBeEnabled();
    await page.getByLabel('Código', { exact: true }).fill(creada.codigo);
    await page.getByLabel('Nombre', { exact: true }).fill(creada.nombre);
    await elegir(page, 'Unidad superior', BIOBIO);
    await page.getByRole('button', { name: 'Crear unidad' }).click();

    await expect(page).toHaveURL(/\/administracion\/unidades$/);
    await expect(page.getByText('Se creó la unidad.')).toBeVisible();
    await page.goto(`/administracion/unidades?q=${creada.codigo}`);
    const filaCreada = unidades.getByRole('row').filter({ hasText: creada.codigo });
    await expect(filaCreada).toContainText(creada.nombre);
    await expect(filaCreada).toContainText('Dirección Regional del Biobío');

    await page.goto('/administracion/unidades/carga-masiva');
    await expect(page.getByRole('button', { name: 'Revisar archivo' })).toBeEnabled();
    await page.getByLabel('Archivo', { exact: true }).setInputFiles({
      name: 'unidades.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        `codigo,nombre,tipo,codigo superior\n${cargada.codigo},${cargada.nombre},Residencia Familiar,R08\n`,
        'utf8',
      ),
    });
    await page.getByRole('button', { name: 'Revisar archivo' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Vista previa' })).toBeVisible();
    await expect(principal.getByText('Lista para cargar', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Cargar 1 unidad' }).click();
    await expect(principal.getByRole('status')).toHaveText('Se cargó 1 unidad.');

    await page.goto(`/administracion/unidades?q=${cargada.codigo}`);
    await expect(unidades.getByRole('row').filter({ hasText: cargada.codigo })).toContainText(
      cargada.nombre,
    );
  });
});

test.describe('B.2 administración sin permiso', () => {
  test.use({ storageState: SIN_SESION });

  test('B.2 sin permisos de administración, el menú no muestra Administración y cada pantalla responde 403', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    const correo = correoDePrueba('sin-roles', informacion.project.name);
    crearUsuarioDePrueba(correo, CLAVE);

    await ingresar(page, correo, CLAVE);
    const menu = await menuPrincipal(page);
    await expect(menu.getByRole('link', { name: 'Administración' })).toHaveCount(0);

    for (const pantalla of PANTALLAS) {
      const respuesta = await page.goto(pantalla);

      expect(respuesta?.status(), pantalla).toBe(403);
      await expect(page, pantalla).toHaveURL(new RegExp(`${pantalla}$`));
      await expect(
        page.getByRole('heading', { level: 1, name: 'No tiene permiso para esta acción' }),
      ).toBeVisible();
    }
  });
});

import { expect, test } from '@playwright/test';

import {
  correoDePrueba,
  crearUsuarioDePrueba,
  hayBaseLocal,
  MOTIVO_SIN_BASE_LOCAL,
} from './utilidades/datos';
import { elegir, ingresar, menuPrincipal, sufijoDePrueba } from './utilidades/plataforma';
import { ARCHIVO_DE_SESION, SIN_SESION } from './utilidades/sesion';

/**
 * Perfiles y roles (T1.4: B.1, B.2, L.2). La persona de prueba trabaja en la página del perfil
 * (escritorio o teléfono). El administrador de la semilla trabaja en otra ventana, con la sesión que
 * guardó la preparación. La prueba crea datos, así que corre solo con la base del equipo.
 */
const CLAVE = 'clave-de-prueba-larga';

const SIN_PERMISO = 'No tiene permiso para esta acción';

test.use({ storageState: SIN_SESION });

test.describe('B.2 L.2 B.1 perfiles y roles', () => {
  test('B.2 L.2 B.1 el administrador crea un rol y lo asigna; al quitarle el permiso, la opción desaparece del menú y la acción falla', async ({
    page,
    browser,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    const perfil = informacion.project.name;
    const sufijo = sufijoDePrueba(perfil);
    const correo = correoDePrueba('roles', perfil);
    const nombreDelRol = `Apoyo de unidades ${sufijo}`;
    crearUsuarioDePrueba(correo, CLAVE);

    const ventanaDelAdministrador = await browser.newContext({
      baseURL: informacion.project.use.baseURL,
      extraHTTPHeaders: informacion.project.use.extraHTTPHeaders,
      locale: 'es-CL',
      timezoneId: 'America/Santiago',
      storageState: ARCHIVO_DE_SESION,
    });
    const administracion = await ventanaDelAdministrador.newPage();
    const permisoDeUnidades = administracion
      .getByRole('group', { name: 'Administración', exact: true })
      .getByLabel('Unidades y centros de responsabilidad');
    const usuariosConElRol = administracion.getByRole('table', { name: 'Usuarios con este rol' });

    // El administrador crea un rol con un solo permiso y lo asigna con alcance en el Biobío.
    // Cada formulario se llena cuando su botón se activa: antes, React todavía no lo maneja.
    await administracion.goto('/administracion/roles/nuevo');
    await expect(administracion.getByRole('button', { name: 'Crear rol' })).toBeEnabled();
    await administracion.getByLabel('Nombre del rol').fill(nombreDelRol);
    await permisoDeUnidades.check();
    await administracion.getByRole('button', { name: 'Crear rol' }).click();
    await expect(
      administracion.getByRole('heading', { level: 1, name: nombreDelRol }),
    ).toBeVisible();
    await expect(administracion.getByRole('button', { name: 'Asignar rol' })).toBeEnabled();
    await administracion.getByLabel('Correo del usuario').fill(correo);
    await elegir(administracion, 'Unidad de alcance', 'R08 · Dirección Regional del Biobío');
    await administracion.getByRole('button', { name: 'Asignar rol' }).click();
    await expect(usuariosConElRol).toContainText(correo);

    // La persona ingresa y ve Administración. «Nueva unidad» le ofrece solo su región.
    await ingresar(page, correo, CLAVE);
    await expect(
      (await menuPrincipal(page)).getByRole('link', { name: 'Administración' }),
    ).toBeVisible();
    await page.goto('/administracion');
    const principal = page.getByRole('main');
    await expect(principal.getByRole('link', { name: /^Unidades organizacionales/ })).toBeVisible();
    await expect(principal.getByRole('link', { name: /^Perfiles y roles/ })).toHaveCount(0);
    await page.goto('/administracion/unidades/nueva');
    await expect(page.getByRole('button', { name: 'Crear unidad' })).toBeEnabled();
    await page.getByLabel('Código', { exact: true }).fill(`RF-${sufijo}`);
    await page.getByLabel('Nombre', { exact: true }).fill(`Residencia Familiar ${sufijo}`);
    await page.getByLabel('Unidad superior', { exact: true }).click();
    await expect(page.getByRole('option')).toHaveText(['R08 · Dirección Regional del Biobío']);
    await page.getByRole('option').click();

    // Con el formulario abierto, el administrador le quita el permiso al rol.
    await permisoDeUnidades.uncheck();
    await administracion.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(administracion.getByText('Se guardaron los cambios del rol.')).toBeVisible();

    // La acción falla, la opción desaparece del menú y la dirección responde 403.
    await page.getByRole('button', { name: 'Crear unidad' }).click();
    await expect(page.getByText(`${SIN_PERMISO}.`)).toBeVisible();
    const respuesta = await page.goto('/administracion/unidades/nueva');
    expect(respuesta?.status()).toBe(403);
    await expect(page.getByRole('heading', { level: 1, name: SIN_PERMISO })).toBeVisible();
    await expect(
      (await menuPrincipal(page)).getByRole('link', { name: 'Administración' }),
    ).toHaveCount(0);

    // El administrador le quita el rol y lo desactiva.
    await usuariosConElRol.getByRole('button', { name: 'Quitar rol a Persona de prueba' }).click();
    await administracion
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Quitar rol' })
      .click();
    await expect(administracion.getByText('Nadie tiene este rol')).toBeVisible();
    await administracion.getByRole('button', { name: 'Desactivar' }).click();
    await administracion
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Desactivar' })
      .click();
    await expect(administracion.getByText('Se desactivó el rol.')).toBeVisible();

    await ventanaDelAdministrador.close();
  });
});

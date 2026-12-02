import { expect, test, type Page } from '@playwright/test';

import { correoDePrueba, hayBaseLocal, MOTIVO_SIN_BASE_LOCAL } from './utilidades/datos';
import { elegir, ingresar, sufijoDePrueba } from './utilidades/plataforma';
import { credencialesDePrueba, SIN_SESION } from './utilidades/sesion';

/**
 * Administración de usuarios (T1.5: B.1, B.7, B.8). El administrador de la semilla trabaja en la
 * página del perfil (escritorio o teléfono), con la sesión que guardó la preparación. La persona de
 * prueba trabaja en otra ventana. La prueba crea datos, así que corre solo con la base del equipo.
 */
const CLAVE_TEMPORAL = 'temporal-de-prueba-12';
const CLAVE = 'clave-de-prueba-larga';
const MOTIVO = 'Prueba de bloqueo de extremo a extremo.';
const BIOBIO = 'R08 · Dirección Regional del Biobío';

/** Intenta ingresar y espera el rechazo, que no dice por qué. */
async function ingresoRechazado(page: Page, correo: string, clave: string): Promise<void> {
  await page.goto('/ingresar');
  await expect(page.getByRole('button', { name: 'Ingresar' })).toBeEnabled();
  await page.getByLabel('Correo').fill(correo);
  await page.getByLabel('Contraseña').fill(clave);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Correo o contraseña incorrectos.' }),
  ).toBeVisible();
}

test.describe('B.1 B.7 B.8 administración de usuarios', () => {
  test('B.1 B.7 B.8 el administrador crea un usuario, que cambia su contraseña temporal al entrar; bloqueado pierde su sesión y no entra, y desbloqueado entra de nuevo', async ({
    page,
    browser,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    const perfil = informacion.project.name;
    const correo = correoDePrueba('usuario', perfil);
    const nombre = `Persona de prueba ${sufijoDePrueba(perfil)}`;
    const principal = page.getByRole('main');

    // El administrador crea el usuario con una contraseña temporal.
    await page.goto('/administracion');
    await principal.getByRole('link', { name: /^Usuarios/ }).click();
    await principal.getByRole('link', { name: 'Nuevo usuario' }).click();
    await expect(page.getByRole('button', { name: 'Crear usuario' })).toBeEnabled();
    await page.getByLabel('Nombre', { exact: true }).fill(nombre);
    await page.getByLabel('Correo', { exact: true }).fill(correo);
    await page.getByLabel('Cargo (opcional)').fill('Encargada de residencia');
    await elegir(page, 'Unidad principal', BIOBIO);
    await page.getByLabel('Contraseña temporal').fill(CLAVE_TEMPORAL);
    await page.getByRole('button', { name: 'Crear usuario' }).click();
    await expect(page.getByRole('heading', { level: 1, name: nombre })).toBeVisible();
    await expect(principal.getByText('Debe cambiar su contraseña')).toBeVisible();
    await expect(principal).toContainText(BIOBIO);

    // La persona ingresa en otra ventana y cambia la contraseña temporal antes de seguir.
    const ventanaDeLaPersona = await browser.newContext({
      baseURL: informacion.project.use.baseURL,
      extraHTTPHeaders: informacion.project.use.extraHTTPHeaders,
      locale: 'es-CL',
      timezoneId: 'America/Santiago',
      storageState: SIN_SESION,
    });
    const persona = await ventanaDeLaPersona.newPage();
    await persona.goto('/ingresar');
    await expect(persona.getByRole('button', { name: 'Ingresar' })).toBeEnabled();
    await persona.getByLabel('Correo').fill(correo);
    await persona.getByLabel('Contraseña').fill(CLAVE_TEMPORAL);
    await persona.getByRole('button', { name: 'Ingresar' }).click();
    await expect(persona).toHaveURL(/\/cambiar-clave$/);
    await expect(persona.getByRole('button', { name: 'Cambiar contraseña' })).toBeEnabled();
    await persona.getByLabel('Contraseña actual').fill(CLAVE_TEMPORAL);
    await persona.getByLabel('Contraseña nueva', { exact: true }).fill(CLAVE);
    await persona.getByLabel('Repita la contraseña nueva').fill(CLAVE);
    await persona.getByRole('button', { name: 'Cambiar contraseña' }).click();
    await expect(persona).toHaveURL(/\/inicio$/);

    // El administrador ve la sesión abierta y bloquea al usuario con un motivo.
    await page.reload();
    await expect(principal.getByText('Debe cambiar su contraseña')).toHaveCount(0);
    await expect(
      page.getByRole('table', { name: 'Sesiones abiertas' }).getByRole('row'),
    ).toHaveCount(2);
    await page.getByRole('button', { name: 'Bloquear' }).click();
    const bloqueo = page.getByRole('alertdialog');
    await bloqueo.getByLabel('Motivo').fill(MOTIVO);
    await bloqueo.getByRole('button', { name: 'Bloquear' }).click();
    await expect(page.getByText('Se bloqueó al usuario y se cerraron sus sesiones.')).toBeVisible();
    await expect(principal.getByText('Bloqueado', { exact: true })).toBeVisible();

    // La persona pierde su sesión en el acto y no puede volver a entrar.
    await persona.goto('/inicio');
    await expect(persona).toHaveURL(/\/ingresar/);
    await ingresoRechazado(persona, correo, CLAVE);

    // Al desbloquearlo, entra de nuevo.
    await page.getByRole('button', { name: 'Desbloquear' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Desbloquear' }).click();
    await expect(page.getByText('Se desbloqueó al usuario.')).toBeVisible();
    await ingresar(persona, correo, CLAVE);

    await ventanaDeLaPersona.close();
  });

  test('B.1 B.8 la cuenta de demostración se ve en su ficha sin acciones para editarla ni bloquearla', async ({
    page,
  }) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    const correo = credencialesDePrueba()?.correo ?? '';
    const usuarios = page.getByRole('table', { name: 'Usuarios' });

    await page.goto(`/administracion/usuarios?q=${encodeURIComponent(correo)}`);
    await usuarios.getByRole('row').filter({ hasText: correo }).getByRole('link').click();

    const principal = page.getByRole('main');
    await expect(principal.getByText('Cuenta de demostración', { exact: true })).toBeVisible();
    await expect(principal.getByText(/^Es una cuenta de demostración/)).toBeVisible();
    for (const accion of ['Bloquear', 'Desactivar', 'Guardar cambios', 'Restablecer contraseña']) {
      await expect(page.getByRole('button', { name: accion })).toHaveCount(0);
    }
  });
});

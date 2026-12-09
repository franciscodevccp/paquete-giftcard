import { expect, type Locator, type Page } from '@playwright/test';

/** Bajo este ancho el menú lateral pasa a ser un panel deslizable (src/hooks/use-mobile.ts). */
const ANCHO_DE_TELEFONO = 768;

/** Ingresa desde /ingresar con la cuenta dada y espera llegar a Inicio. */
export async function ingresar(page: Page, correo: string, clave: string): Promise<void> {
  await page.goto('/ingresar');
  // El botón se activa cuando el formulario ya responde en el navegador.
  await expect(page.getByRole('button', { name: 'Ingresar' })).toBeEnabled();
  await page.getByLabel('Correo').fill(correo);
  await page.getByLabel('Contraseña').fill(clave);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  // Con varios carriles corriendo pruebas, el ingreso (que verifica la contraseña con argon2) y la
  // primera carga de Inicio superaron los 5 s comunes (PROGRESO.md, notas de los carriles 2 y 3).
  await expect(page).toHaveURL(/\/inicio$/, { timeout: 30_000 });
}

/** El menú principal, a la vista. En el teléfono se abre desde la barra superior. */
export async function menuPrincipal(page: Page): Promise<Locator> {
  if ((page.viewportSize()?.width ?? 0) < ANCHO_DE_TELEFONO) {
    await page.getByRole('banner').getByRole('button', { name: 'Abrir o cerrar el menú' }).click();
  }
  const menu = page.getByRole('navigation', { name: 'Menú principal' });
  await expect(menu.getByRole('link', { name: 'Ayuda' })).toBeVisible();
  return menu;
}

/** Elige una opción de un campo de selección (src/components/comunes/formulario.tsx). */
export async function elegir(page: Page, etiqueta: string, opcion: string): Promise<void> {
  await page.getByLabel(etiqueta, { exact: true }).click();
  await page.getByRole('option', { name: opcion, exact: true }).click();
  // Al terminar de cerrarse, la lista devuelve el foco a su campo. Si la prueba ya está escribiendo
  // en otro campo, ese texto se pierde: en el teléfono el cierre tarda más.
  await expect(page.getByRole('listbox')).toHaveCount(0);
}

/** Ninguna pantalla requiere desplazar la página completa de lado (O.7). */
export async function sinDesbordeHorizontal(page: Page): Promise<void> {
  const desborde = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(desborde, page.url()).toBeLessThanOrEqual(0);
}

/**
 * Sufijo para los códigos y nombres que crea una prueba: distinto en cada corrida y en cada perfil.
 * Lleva solo mayúsculas y números, para que sirva en un código de unidad.
 */
export function sufijoDePrueba(perfil: string): string {
  return `${perfil.charAt(0).toUpperCase()}${Date.now().toString(36).toUpperCase()}`;
}

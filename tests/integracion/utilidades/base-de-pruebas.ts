/** Sufijo obligatorio del nombre de la base donde corren las utilidades que preparan o vacían datos. */
export const SUFIJO_BASE_DE_PRUEBAS = '_pruebas';

/**
 * Detiene cualquier utilidad de prueba que vaya a usar una base que no sea de pruebas: el nombre de
 * la base debe terminar en «_pruebas». El mensaje nunca muestra la URL, que lleva la contraseña.
 */
export function exigirBaseDePruebas(url: string): void {
  let nombre: string;
  try {
    nombre = decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
  } catch {
    throw new Error('La URL de la base de pruebas no es válida.');
  }
  if (!nombre.endsWith(SUFIJO_BASE_DE_PRUEBAS)) {
    throw new Error(
      `Las utilidades de prueba solo corren en una base de pruebas, cuyo nombre termina en ` +
        `«${SUFIJO_BASE_DE_PRUEBAS}». Esta se llama «${nombre}».`,
    );
  }
}

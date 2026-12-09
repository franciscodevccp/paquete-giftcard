/**
 * Nombres que acepta el almacén de respaldos, en disco y en el bucket: letras, dígitos, guiones y
 * puntos, sin empezar con punto ni llevar «..» ni «/». Así ninguno sale de la carpeta de los
 * respaldos, y los archivos temporales del disco, que empiezan con punto, no se listan.
 */
const NOMBRE_SEGURO = /^[0-9A-Za-z][0-9A-Za-z._-]{0,199}$/;

export function esNombreDeRespaldo(nombre: string): boolean {
  return NOMBRE_SEGURO.test(nombre) && !nombre.includes('..');
}

/** El nombre, si es uno que acepta el almacén de respaldos. */
export function exigirNombreDeRespaldo(nombre: string): string {
  if (!esNombreDeRespaldo(nombre)) {
    throw new Error(`Nombre de archivo de respaldo inválido: ${nombre}`);
  }
  return nombre;
}

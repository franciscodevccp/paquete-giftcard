import { randomUUID } from 'node:crypto';

/** Claves que genera `nuevaClaveDeAlmacen`: `2026/12/<uuid>`. */
const FORMATO_DE_CLAVE =
  /^\d{4}\/\d{2}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Clave nueva para un archivo: año y mes, y un identificador aleatorio (`2026/12/<uuid>`). No lleva
 * el nombre del archivo ni ningún dato personal: el nombre original se guarda como dato del
 * documento (docs/08-seguridad.md, sección 5).
 */
export function nuevaClaveDeAlmacen(ahora: Date): string {
  const anio = ahora.getUTCFullYear();
  const mes = String(ahora.getUTCMonth() + 1).padStart(2, '0');
  return `${anio}/${mes}/${randomUUID()}`;
}

/**
 * La clave, si tiene el formato de la plataforma. Los adaptadores aceptan solo esas claves, así que
 * ninguna lee ni escribe fuera de su carpeta o de su bucket.
 */
export function exigirClaveDeAlmacen(clave: string): string {
  if (!FORMATO_DE_CLAVE.test(clave)) throw new Error(`Clave de almacén inválida: ${clave}`);
  return clave;
}

import { createHash, randomInt } from 'node:crypto';

import {
  ALFABETO_DEL_CODIGO,
  formatearCodigoDeVerificacion,
  LARGO_DEL_CODIGO,
} from '@/lib/documentos';
import { aJson, jsonCanonico } from '@/server/auditoria/huella';

/**
 * Lo que permite comprobar un documento generado (O.4; docs/05-reglas-de-negocio.md, sección 7): su
 * código de verificación y la huella de su contenido.
 */

/** Código de verificación nuevo: 12 caracteres al azar del alfabeto de Crockford (60 bits). */
export function nuevoCodigoDeVerificacion(): string {
  let caracteres = '';
  for (let indice = 0; indice < LARGO_DEL_CODIGO; indice += 1) {
    caracteres += ALFABETO_DEL_CODIGO.charAt(randomInt(ALFABETO_DEL_CODIGO.length));
  }
  return formatearCodigoDeVerificacion(caracteres);
}

/**
 * Huella del contenido: el SHA-256 de su JSON canónico, en hexadecimal. Da lo mismo con el contenido
 * recién armado que con el que devuelve la base, porque ambos pasan a JSON puro y las claves se
 * ordenan.
 */
export function huellaDelContenido(contenido: unknown): string {
  return createHash('sha256')
    .update(jsonCanonico(aJson(contenido)))
    .digest('hex');
}

/** SHA-256 de un archivo, en hexadecimal. */
export function huellaDelArchivo(archivo: Uint8Array): string {
  return createHash('sha256').update(archivo).digest('hex');
}

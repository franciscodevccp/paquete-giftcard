import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';

import type { Almacen } from './index';

/** Claves que genera `nuevaClaveDeAlmacen`: `2026/12/<uuid>`. */
const FORMATO_DE_CLAVE =
  /^\d{4}\/\d{2}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Almacén en una carpeta del disco: el de desarrollo, el de las pruebas y el de la DEMO, que monta
 * la carpeta como volumen del contenedor (docs/07-arquitectura-y-stack.md, «Despliegue»). Solo
 * acepta claves con el formato de la plataforma, así que ninguna escribe fuera de la carpeta.
 */
export function crearAlmacenLocal(carpeta: string): Almacen {
  const raiz = resolve(carpeta);

  function rutaDe(clave: string): string {
    if (!FORMATO_DE_CLAVE.test(clave)) throw new Error(`Clave de almacén inválida: ${clave}`);
    const ruta = resolve(raiz, ...clave.split('/'));
    if (!ruta.startsWith(raiz + sep)) throw new Error(`Clave de almacén inválida: ${clave}`);
    return ruta;
  }

  return {
    async guardar(clave, contenido) {
      const ruta = rutaDe(clave);
      await mkdir(dirname(ruta), { recursive: true });
      // «wx»: falla si el archivo ya existe. Un archivo guardado no se reemplaza.
      await writeFile(ruta, contenido, { flag: 'wx' });
    },
    async leer(clave) {
      return new Uint8Array(await readFile(rutaDe(clave)));
    },
  };
}

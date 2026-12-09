import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';

import { exigirClaveDeAlmacen } from './claves';
import type { Almacen } from './index';

/**
 * Almacén en una carpeta del disco: el de desarrollo, el de las pruebas y el de la DEMO, que monta
 * la carpeta como volumen del contenedor (docs/07-arquitectura-y-stack.md, «Despliegue»). Solo
 * acepta claves con el formato de la plataforma, así que ninguna lee ni escribe fuera de la carpeta.
 */
export function crearAlmacenLocal(carpeta: string): Almacen {
  const raiz = resolve(carpeta);

  function rutaDe(clave: string): string {
    const ruta = resolve(raiz, ...exigirClaveDeAlmacen(clave).split('/'));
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
    async eliminar(clave) {
      // `force`: si el archivo no existe, no hay nada que borrar.
      await rm(rutaDe(clave), { force: true });
    },
  };
}

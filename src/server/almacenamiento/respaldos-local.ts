import { randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { link, mkdir, readdir, rm, stat, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';

import type { AlmacenDeRespaldos } from './respaldos';

/**
 * Nombres que acepta la carpeta: letras, dígitos, guiones y puntos, sin empezar con punto ni llevar
 * «..». Así ninguno sale de la carpeta, y los archivos temporales, que empiezan con punto, no se
 * listan.
 */
const NOMBRE_SEGURO = /^[0-9A-Za-z][0-9A-Za-z._-]{0,199}$/;

/**
 * Almacén de respaldos en una carpeta del disco: el de desarrollo, el de las pruebas y el de la
 * DEMO mientras no exista el bucket, con el volumen `respaldos` del servicio `respaldo`
 * (docker/demo/compose.yml).
 */
export function crearAlmacenDeRespaldosLocal(carpeta: string): AlmacenDeRespaldos {
  const raiz = resolve(carpeta);

  const esValido = (nombre: string) => NOMBRE_SEGURO.test(nombre) && !nombre.includes('..');

  function rutaDe(nombre: string): string {
    if (!esValido(nombre)) throw new Error(`Nombre de archivo de respaldo inválido: ${nombre}`);
    return join(raiz, nombre);
  }

  return {
    async guardar(nombre, contenido) {
      const destino = rutaDe(nombre);
      await mkdir(raiz, { recursive: true });
      // Se escribe con un nombre temporal, que `listar` no muestra, y se publica completo.
      const temporal = join(raiz, `.${nombre}.${randomUUID()}.parcial`);
      try {
        await pipeline(contenido, createWriteStream(temporal, { flags: 'wx' }));
        // `link` falla si el destino ya existe: un archivo guardado nunca se reemplaza.
        await link(temporal, destino);
      } finally {
        await rm(temporal, { force: true });
      }
    },

    leer(nombre) {
      return createReadStream(rutaDe(nombre));
    },

    async listar() {
      let entradas;
      try {
        entradas = await readdir(raiz, { withFileTypes: true });
      } catch (error) {
        // Sin carpeta todavía no hay respaldos.
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
        throw error;
      }
      const archivos = [];
      for (const entrada of entradas) {
        if (!entrada.isFile() || !esValido(entrada.name)) continue;
        const { size } = await stat(join(raiz, entrada.name));
        archivos.push({ nombre: entrada.name, bytes: size });
      }
      return archivos;
    },

    async borrar(nombre) {
      await unlink(rutaDe(nombre));
    },
  };
}

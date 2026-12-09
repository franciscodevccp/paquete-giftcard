// Empaqueta los procesos que la imagen ejecuta junto a la salida autónoma de Next.js, cada uno en un
// solo archivo con todas sus dependencias (docs/07-arquitectura-y-stack.md):
// - src/worker.ts → dist/trabajos.mjs, el proceso de trabajos («Tareas en segundo plano»):
//   node trabajos.mjs.
// - src/respaldo.ts → dist/respaldo.mjs, el respaldo de la base («Respaldo y recuperación»):
//   node respaldo.mjs <orden>.
import { existsSync, lstatSync, mkdirSync, realpathSync, symlinkSync } from 'node:fs';
import path from 'node:path';

import { build } from 'esbuild';

// Paquetes que no se empaquetan: los procesos los cargan desde la salida autónoma de Next.js, que los
// trae porque la aplicación también los usa. Un binario nativo (.node) no se puede empaquetar
// (`@node-rs/argon2`, src/server/claves.ts). `pdfmake` lee sus fuentes y sus módulos de Node.js en
// tiempo de ejecución, y el proceso de trabajos genera los documentos pendientes
// (src/server/trabajos/documentos.ts). `@google-cloud/storage` es el almacén con
// ALMACEN_PROVEEDOR=gcs. Los dos últimos están en `serverExternalPackages` (next.config.mts).
const EXTERNOS = ['@node-rs/argon2', 'pdfmake', '@google-cloud/storage'];

await build({
  entryPoints: { trabajos: 'src/worker.ts', respaldo: 'src/respaldo.ts' },
  outdir: 'dist',
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  target: 'node26',
  format: 'esm',
  external: EXTERNOS,
  // Las dependencias en CommonJS siguen pudiendo usar require dentro del archivo ESM.
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
  legalComments: 'none',
  logLevel: 'warning',
});

/**
 * Deja cada paquete externo en `node_modules` de la salida autónoma, donde lo busca Node.js al correr
 * `node trabajos.mjs` junto a ella. Next.js 16 enlaza un paquete que la aplicación carga con
 * `import()`, como `@google-cloud/storage`, solo con un alias propio
 * (`.next/node_modules/<paquete>-<hash>`), y el proceso de trabajos no lo encontraría. Se enlaza a la
 * copia que la salida ya trae, sin copiar archivos. Si la salida no trae un paquete, la construcción
 * falla aquí y no al ejecutar el proceso.
 */
function enlazarExternos(salida) {
  for (const paquete of EXTERNOS) {
    const enlace = path.join(salida, 'node_modules', paquete);
    if (existsSync(path.join(enlace, 'package.json'))) continue;
    // La salida guarda la copia del paquete en la misma ruta que tiene en el proyecto.
    const enElProyecto = path.join('node_modules', paquete);
    const copia = existsSync(enElProyecto)
      ? path.join(salida, path.relative(process.cwd(), realpathSync(enElProyecto)))
      : undefined;
    if (
      !copia ||
      !existsSync(path.join(copia, 'package.json')) ||
      lstatSync(enlace, { throwIfNoEntry: false })
    ) {
      throw new Error(
        `La salida autónoma de Next.js no trae ${paquete}, que el proceso de trabajos carga desde ella.`,
      );
    }
    mkdirSync(path.dirname(enlace), { recursive: true });
    try {
      symlinkSync(path.relative(path.dirname(enlace), copia), enlace, 'dir');
    } catch (error) {
      // Windows sin permiso para crear enlaces simbólicos: un punto de unión, como hace Next.js.
      if (process.platform !== 'win32' || error.code !== 'EPERM') throw error;
      symlinkSync(copia, enlace, 'junction');
    }
  }
}

const salida = path.resolve('.next', 'standalone');
if (existsSync(salida)) {
  enlazarExternos(salida);
} else {
  console.warn(
    'Sin salida autónoma de Next.js: los paquetes externos se enlazan después de `pnpm build`.',
  );
}

// Empaqueta los procesos que la imagen ejecuta junto a la salida autónoma de Next.js, cada uno en un
// solo archivo con todas sus dependencias (docs/07-arquitectura-y-stack.md):
// - src/worker.ts → dist/trabajos.mjs, el proceso de trabajos («Tareas en segundo plano»):
//   node trabajos.mjs.
// - src/respaldo.ts → dist/respaldo.mjs, el respaldo de la base («Respaldo y recuperación»):
//   node respaldo.mjs <orden>.
import { build } from 'esbuild';

await build({
  entryPoints: { trabajos: 'src/worker.ts', respaldo: 'src/respaldo.ts' },
  outdir: 'dist',
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  target: 'node26',
  format: 'esm',
  // Un binario nativo (.node) no se puede empaquetar. El proceso carga el paquete desde la salida
  // autónoma de Next.js, que lo trae porque la aplicación lo usa (src/server/claves.ts).
  external: ['@node-rs/argon2'],
  // Las dependencias en CommonJS siguen pudiendo usar require dentro del archivo ESM.
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
  legalComments: 'none',
  logLevel: 'warning',
});

// Empaqueta el proceso de trabajos (src/worker.ts) en un solo archivo, dist/trabajos.mjs, con todas
// sus dependencias. La imagen lo ejecuta junto a la salida autónoma de Next.js:
// node trabajos.mjs (docs/07-arquitectura-y-stack.md, «Tareas en segundo plano»).
import { build } from 'esbuild';

await build({
  entryPoints: ['src/worker.ts'],
  outfile: 'dist/trabajos.mjs',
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

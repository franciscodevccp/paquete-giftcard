// Escribe en prisma/schema.prisma los modelos de Better Auth (user, session, account, verification y
// los de sus plugins) con su propia CLI, en la misma versión de `better-auth` (docs/07, «Trampas
// conocidas»). Las opciones que definen las tablas están en src/server/auth-opciones.ts.
//
//   pnpm auth:esquema     y después     pnpm db:migrar
//
// La CLI escribe el identificador como `dbgenerated("pg_catalog.gen_random_uuid()")`, y PostgreSQL
// lo guarda como `gen_random_uuid()`. Prisma vería siempre esa diferencia y pediría una migración
// nueva en cada `migrate dev`, así que el script deja la expresión como la guarda la base.
// La CLI también deja una línea en blanco entre cada comentario `///` y su modelo o enumeración, y
// así el comentario deja de documentarlo: el script la quita.
//
// La CLI agrega los campos nuevos y conserva los que ya existen: el tipo UUID y la relación de
// `unidadPrincipalId` se escriben a mano en el esquema y no se pierden al volver a generarlo.
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const VERSION_DE_LA_CLI = '1.7.28';
const ESQUEMA = 'prisma/schema.prisma';

// Comandos fijos, sin datos de afuera. Pasan por la consola porque en Windows pnpm es un archivo .cmd.
execSync(
  `pnpm dlx auth@${VERSION_DE_LA_CLI} generate --config scripts/esquema-de-auth.ts ` +
    `--adapter prisma --dialect postgresql --output ${ESQUEMA} --yes`,
  { stdio: 'inherit' },
);

const esquema = readFileSync(ESQUEMA, 'utf8');
writeFileSync(
  ESQUEMA,
  esquema
    .replaceAll('dbgenerated("pg_catalog.gen_random_uuid()")', 'dbgenerated("gen_random_uuid()")')
    .replace(/(\/\/\/[^\n]*\n)\n+(?=(?:model|enum) )/g, '$1'),
);
execSync('pnpm exec prisma format', { stdio: 'inherit' });

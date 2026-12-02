import 'dotenv/config';

import { defineConfig } from 'prisma/config';

/**
 * Configuración de Prisma (docs/07-arquitectura-y-stack.md, «Base de datos»).
 *
 * Prisma 7 no carga `.env` por su cuenta: lo carga `dotenv/config`, sin pisar las variables que ya
 * vienen del entorno. Así las pruebas aplican las migraciones a la base de pruebas.
 *
 * Las migraciones usan el usuario dueño del esquema (`DATABASE_URL_MIGRACIONES`), nunca el de la
 * aplicación. Se lee de `process.env` y no con `env()`, que falla si la variable no existe:
 * `prisma generate` no necesita base de datos y debe funcionar en una máquina limpia.
 */
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/semilla/index.ts' },
  datasource: { url: process.env.DATABASE_URL_MIGRACIONES ?? '' },
});

import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from '@/generated/prisma/client';

import { entorno } from './entorno';

/**
 * Cliente de Prisma: el único punto de acceso a la base de datos (docs/07-arquitectura-y-stack.md).
 *
 * Se conecta con el usuario de la aplicación (`DATABASE_URL`), que puede leer, insertar y
 * actualizar, pero no borrar filas ni crear o borrar tablas (docs/07, «Base de datos»).
 *
 * El cliente se crea en el primer uso y no al importar este módulo: así `next build` puede cargar
 * las páginas sin variables de entorno. Al crearlo se valida el entorno, que el servidor ya validó
 * al arrancar (src/instrumentation.ts).
 *
 * Hay un solo cliente por proceso, con el grupo de conexiones por defecto de `pg` (10 conexiones).
 * Se guarda en `globalThis` para que la recarga en caliente de `next dev` no abra grupos nuevos.
 */

const proceso = globalThis as typeof globalThis & { clientePrisma?: PrismaClient };

function cliente(): PrismaClient {
  proceso.clientePrisma ??= new PrismaClient({
    adapter: new PrismaPg({ connectionString: entorno().DATABASE_URL }),
  });
  return proceso.clientePrisma;
}

export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_objetivo, propiedad) {
    const real = cliente();
    const valor: unknown = Reflect.get(real, propiedad, real);
    return typeof valor === 'function' ? valor.bind(real) : valor;
  },
});

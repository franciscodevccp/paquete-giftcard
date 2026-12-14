/**
 * Órdenes del reinicio diario de la DEMO (T14.2; docs/operacion/reinicio-diario.md). Las ejecuta
 * docker/demo/reiniciar-demo.sh con el servicio `reinicio` de docker/demo/compose.yml:
 *
 *   pnpm reinicio-demo comprobar
 *   pnpm reinicio-demo cerrar --desde <fecha ISO> --base-anterior <nombre> --minutos <n> --informes <n>
 *
 * `comprobar` revisa, en la base nueva y antes del cambio, que cada cuenta de demostración pueda
 * ingresar; `cerrar` limpia el almacén y registra el reinicio. Solo corren con ENTORNO=demo.
 * Terminan con código 1 si encontraron problemas y 2 si la orden no es válida.
 */
import { db } from '@/server/db';
import { ejecutarOrdenDeReinicio } from '@/server/demo/reinicio';

async function principal(argumentos: string[]): Promise<number> {
  try {
    return await ejecutarOrdenDeReinicio(argumentos, {
      variables: process.env,
      db,
      ahora: () => new Date(),
      escribir: (texto) => console.info(texto),
      avisar: (texto) => console.error(texto),
    });
  } finally {
    try {
      await db.$disconnect();
    } catch {
      // Si la orden no llegó a usar la base, no hay conexión que cerrar.
    }
  }
}

principal(process.argv.slice(2)).then(
  (codigo) => {
    // Sin process.exit: así la salida estándar termina de escribirse antes de salir.
    process.exitCode = codigo;
  },
  (error: unknown) => {
    console.error(
      'El reinicio no pudo terminar:',
      error instanceof Error ? error.message : String(error),
    );
    process.exitCode = 1;
  },
);

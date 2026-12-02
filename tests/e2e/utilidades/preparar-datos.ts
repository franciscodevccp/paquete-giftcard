/**
 * Datos de prueba para las pruebas de extremo a extremo, en la base del equipo. Lo ejecuta
 * tests/e2e/utilidades/datos.ts con los valores de `.env.example`:
 *
 *   tsx tests/e2e/utilidades/preparar-datos.ts usuario <correo> <clave> [debe-cambiar]
 *   tsx tests/e2e/utilidades/preparar-datos.ts enlace <correo>
 *
 * `usuario` crea una cuenta propia de la prueba, para no tocar la cuenta compartida. `enlace`
 * escribe el código del último enlace de recuperación de esa cuenta: hace las veces de abrir el
 * correo, que en el equipo solo se escribe en la consola.
 */
import { db } from '../../../src/server/db';
import { crearUsuarioConClave } from '../../../src/server/servicios/usuarios';

async function principal([comando, correo, ...resto]: string[]) {
  if (!correo) throw new Error('Falta el correo');

  if (comando === 'usuario') {
    const [clave, marca] = resto;
    if (!clave) throw new Error('Falta la contraseña');
    // La semilla, que corre antes, ya creó la Dirección Nacional.
    const { id } = await db.$transaction(async (tx) => {
      const nacional = await tx.unidadOrganizacional.findFirstOrThrow({
        where: { tipo: 'NACIONAL' },
        select: { id: true },
      });
      return crearUsuarioConClave(tx, {
        nombre: 'Persona de prueba',
        correo,
        clave,
        unidadPrincipalId: nacional.id,
      });
    });
    if (marca === 'debe-cambiar') {
      await db.user.update({ where: { id }, data: { debeCambiarClave: true } });
    }
    return;
  }

  if (comando === 'enlace') {
    const usuario = await db.user.findUniqueOrThrow({ where: { email: correo } });
    const enlace = await db.verification.findFirstOrThrow({
      where: { value: usuario.id, identifier: { startsWith: 'reset-password:' } },
      orderBy: { createdAt: 'desc' },
    });
    process.stdout.write(enlace.identifier.slice('reset-password:'.length));
    return;
  }

  throw new Error(`Comando desconocido: ${comando ?? '(ninguno)'}`);
}

principal(process.argv.slice(2))
  .then(() => db.$disconnect())
  .catch(async (error: unknown) => {
    console.error(error);
    await db.$disconnect();
    process.exit(1);
  });

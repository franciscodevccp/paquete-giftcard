/**
 * Datos de prueba para las pruebas de extremo a extremo, en la base del equipo. Lo ejecuta
 * tests/e2e/utilidades/datos.ts con los valores de `.env.example`:
 *
 *   tsx tests/e2e/utilidades/preparar-datos.ts usuario <correo> <clave> [debe-cambiar]
 *   tsx tests/e2e/utilidades/preparar-datos.ts enlace <correo>
 *   tsx tests/e2e/utilidades/preparar-datos.ts rol <correo> <nombre del rol>
 *   tsx tests/e2e/utilidades/preparar-datos.ts catalogos <sufijo>
 *   tsx tests/e2e/utilidades/preparar-datos.ts adquisicion <sufijo> <rut>
 *
 * `usuario` crea una cuenta propia de la prueba, para no tocar la cuenta compartida. `enlace`
 * escribe el código del último enlace de recuperación de esa cuenta: hace las veces de abrir el
 * correo, que en el equipo solo se escribe en la consola. `rol` le asigna a la cuenta un rol de
 * sistema con alcance nacional. `catalogos` crea una imputación presupuestaria y una cuenta contable
 * activas, propias de la prueba, para registrar tarjetas. `adquisicion` crea un proveedor con ese RUT
 * y una orden de compra suya, para registrar tarjetas sin crearlos en el formulario.
 */
import { db } from '../../../src/server/db';
import { asignarRolDeSistema } from '../../../src/server/servicios/roles';
import { crearUsuarioConClave } from '../../../src/server/servicios/usuarios';

async function principal([comando, correo, ...resto]: string[]) {
  if (!correo) throw new Error('Falta el correo o el sufijo');

  if (comando === 'catalogos') {
    const sufijo = correo;
    await db.imputacionPresupuestaria.create({
      data: {
        codigo: `I-${sufijo}`,
        subtitulo: '24',
        item: '01',
        asignacion: '004',
        denominacion: `Imputación de prueba ${sufijo}`,
      },
    });
    await db.cuentaContable.create({
      data: { codigo: `C-${sufijo}`, nombre: `Cuenta de prueba ${sufijo}` },
    });
    return;
  }

  if (comando === 'adquisicion') {
    const sufijo = correo;
    const [rut] = resto;
    if (!rut) throw new Error('Falta el RUT');
    const proveedor = await db.proveedor.create({
      data: { rut, razonSocial: `Proveedor de prueba ${sufijo}` },
      select: { id: true },
    });
    await db.origenAdquisicion.create({
      data: {
        tipo: 'ORDEN_COMPRA',
        numero: `OC${sufijo}`,
        fecha: new Date('2026-11-20T00:00:00.000Z'),
        proveedorId: proveedor.id,
      },
    });
    return;
  }

  if (comando === 'rol') {
    const [nombreDeRol] = resto;
    if (!nombreDeRol) throw new Error('Falta el rol');
    await db.$transaction(async (tx) => {
      const usuario = await tx.user.findUniqueOrThrow({
        where: { email: correo },
        select: { id: true },
      });
      const nacional = await tx.unidadOrganizacional.findFirstOrThrow({
        where: { tipo: 'NACIONAL' },
        select: { id: true },
      });
      await asignarRolDeSistema(tx, { usuarioId: usuario.id, nombreDeRol, unidadId: nacional.id });
    });
    return;
  }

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

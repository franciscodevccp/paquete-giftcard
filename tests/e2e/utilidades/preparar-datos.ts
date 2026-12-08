/**
 * Datos de prueba para las pruebas de extremo a extremo, en la base del equipo. Lo ejecuta
 * tests/e2e/utilidades/datos.ts con los valores de `.env.example`:
 *
 *   tsx tests/e2e/utilidades/preparar-datos.ts usuario <correo> <clave> [debe-cambiar]
 *   tsx tests/e2e/utilidades/preparar-datos.ts enlace <correo>
 *   tsx tests/e2e/utilidades/preparar-datos.ts rol <correo> <nombre del rol>
 *   tsx tests/e2e/utilidades/preparar-datos.ts catalogos <sufijo>
 *   tsx tests/e2e/utilidades/preparar-datos.ts adquisicion <sufijo> <rut>
 *   tsx tests/e2e/utilidades/preparar-datos.ts asignacion <identificador> <correo>
 *   tsx tests/e2e/utilidades/preparar-datos.ts carga-demo
 *
 * `usuario` crea una cuenta propia de la prueba, para no tocar la cuenta compartida. `enlace`
 * escribe el código del último enlace de recuperación de esa cuenta: hace las veces de abrir el
 * correo, que en el equipo solo se escribe en la consola. `rol` le asigna a la cuenta un rol de
 * sistema con alcance nacional. `catalogos` crea una imputación presupuestaria y una cuenta contable
 * activas, propias de la prueba, para registrar tarjetas. `adquisicion` crea un proveedor con ese RUT
 * y una orden de compra suya, para registrar tarjetas sin crearlos en el formulario. `asignacion`
 * simula la primera asignación de una tarjeta Disponible, que llega con T3.2: la deja Asignada con
 * su movimiento «Asignación», a nombre de la cuenta. `carga-demo` deja activos los valores de los
 * archivos de carga masiva C-01 y C-02 y la tarjeta GC-DEMO-0001 (docs/09-datos-demo.md), si no
 * existen: los comparten todas las corridas.
 */
import { db } from '../../../src/server/db';
import { asignarRolDeSistema } from '../../../src/server/servicios/roles';
import { crearUsuarioConClave } from '../../../src/server/servicios/usuarios';

/** Valores de los archivos C-01 y C-02 y la tarjeta GC-DEMO-0001 del caso C-03 (docs/09). */
async function prepararCargaDemo(): Promise<void> {
  const proveedor = await db.proveedor.upsert({
    where: { rut: '76543210-3' },
    update: { activo: true },
    create: { rut: '76543210-3', razonSocial: 'Emisora de Tarjetas Demo SpA' },
    select: { id: true },
  });
  const origen = await db.origenAdquisicion.upsert({
    where: { tipo_numero: { tipo: 'ORDEN_COMPRA', numero: 'OC-DEMO-2026-01' } },
    update: { activo: true },
    create: {
      tipo: 'ORDEN_COMPRA',
      numero: 'OC-DEMO-2026-01',
      fecha: new Date('2026-10-15T00:00:00.000Z'),
      proveedorId: proveedor.id,
    },
    select: { id: true },
  });
  const imputacion = await db.imputacionPresupuestaria.upsert({
    where: { codigo: '24-01-008' },
    update: { activa: true },
    create: {
      codigo: '24-01-008',
      subtitulo: '24',
      item: '01',
      asignacion: '008',
      denominacion: 'Programa de protección especializada',
    },
    select: { id: true },
  });
  const cuenta = await db.cuentaContable.upsert({
    where: { codigo: '5310201' },
    update: { activa: true },
    create: { codigo: '5310201', nombre: 'Tarjetas de prepago' },
    select: { id: true },
  });
  const registrada = await db.tarjeta.findUnique({ where: { identificador: 'GC-DEMO-0001' } });
  if (registrada) return;
  const biobio = await db.unidadOrganizacional.findUniqueOrThrow({ where: { codigo: 'R08' } });
  await db.$transaction(async (tx) => {
    const tarjeta = await tx.tarjeta.create({
      data: {
        identificador: 'GC-DEMO-0001',
        proveedorId: proveedor.id,
        origenId: origen.id,
        imputacionId: imputacion.id,
        cuentaContableId: cuenta.id,
        montoInicial: 50_000,
        fechaAdquisicion: new Date('2026-11-02T00:00:00.000Z'),
        fechaVencimiento: new Date('2028-12-31T00:00:00.000Z'),
        estado: 'DISPONIBLE',
        unidadCustodiaId: biobio.id,
      },
      select: { id: true },
    });
    await tx.movimientoTarjeta.create({
      data: {
        tarjetaId: tarjeta.id,
        tipo: 'REGISTRO',
        estadoNuevo: 'DISPONIBLE',
        unidadDestinoId: biobio.id,
        monto: 50_000,
        fecha: new Date(),
      },
    });
  });
}

async function principal([comando, correo, ...resto]: string[]) {
  if (comando === 'carga-demo') {
    await prepararCargaDemo();
    return;
  }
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

  if (comando === 'asignacion') {
    const identificador = correo;
    const [cuenta] = resto;
    if (!cuenta) throw new Error('Falta el correo');
    const usuario = await db.user.findUniqueOrThrow({
      where: { email: cuenta },
      select: { id: true },
    });
    await db.$transaction(async (tx) => {
      const tarjeta = await tx.tarjeta.update({
        where: { identificador, estado: 'DISPONIBLE' },
        data: { estado: 'ASIGNADA', version: { increment: 1 } },
        select: { id: true },
      });
      await tx.movimientoTarjeta.create({
        data: {
          tarjetaId: tarjeta.id,
          tipo: 'ASIGNACION',
          estadoAnterior: 'DISPONIBLE',
          estadoNuevo: 'ASIGNADA',
          usuarioId: usuario.id,
          fecha: new Date(),
        },
      });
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

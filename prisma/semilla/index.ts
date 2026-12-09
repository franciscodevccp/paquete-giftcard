/**
 * Semilla de datos ficticios (docs/09-datos-demo.md): `pnpm db:sembrar`.
 *
 * Por ahora crea la estructura base de unidades: la Dirección Nacional y las 16 direcciones
 * regionales (T1.3); los ocho roles de sistema de docs/03 (T1.4); los catálogos, los estados, las
 * transiciones y los parámetros con sus valores iniciales (T1.7); y la cuenta del administrador
 * (T1.1), para poder ingresar, con la Dirección Nacional como unidad principal, marcada como cuenta
 * de demostración (T1.5) y con el rol «Administrador de plataforma» de alcance nacional (T1.4). La
 * tarea T14.1 la completa con las demás cuentas de demostración y los datos de la DEMO.
 *
 * - Usa el usuario de migraciones (docs/07-arquitectura-y-stack.md, «Base de datos»).
 * - Crea los datos con los servicios de la aplicación, no insertando filas.
 * - Es determinista: lo que ya existe no se toca.
 * - Correo y contraseña salen de `SEMILLA_ADMINISTRADOR_CORREO` y `SEMILLA_ADMINISTRADOR_CLAVE`.
 *   Fuera de desarrollo no acepta los valores de ejemplo de `.env.example`.
 *
 * Prisma 7 no le pasa las variables de `.env`: la semilla las carga, sin pisar las del entorno.
 */
import 'dotenv/config';

const { SEMILLA_ADMINISTRADOR_CORREO, SEMILLA_ADMINISTRADOR_CLAVE, DATABASE_URL_MIGRACIONES } =
  process.env;

function detener(mensaje: string): never {
  console.error(mensaje);
  process.exit(1);
}

if (!SEMILLA_ADMINISTRADOR_CORREO || !SEMILLA_ADMINISTRADOR_CLAVE) {
  detener('Faltan SEMILLA_ADMINISTRADOR_CORREO y SEMILLA_ADMINISTRADOR_CLAVE.');
}
if (!DATABASE_URL_MIGRACIONES) detener('Falta DATABASE_URL_MIGRACIONES.');
if (
  process.env.ENTORNO !== 'desarrollo' &&
  SEMILLA_ADMINISTRADOR_CLAVE.toLowerCase().includes('ejemplo')
) {
  detener('Fuera de desarrollo, la contraseña del administrador no puede ser la de ejemplo.');
}

async function sembrar(correoAdministrador: string, claveAdministrador: string) {
  // Los servicios usan el cliente de la aplicación: aquí se conecta con el usuario de migraciones.
  // Se importan después de cambiar la conexión.
  process.env.DATABASE_URL = DATABASE_URL_MIGRACIONES;
  const { db } = await import('../../src/server/db');
  const { crearUsuarioConClave, marcarComoCuentaDemo } =
    await import('../../src/server/servicios/usuarios');
  const { crearEstructuraBase } = await import('../../src/server/servicios/unidades');
  const { asignarRolDeSistema, crearRolesDeSistema } =
    await import('../../src/server/servicios/roles');
  const { ROL_DEL_ADMINISTRADOR } = await import('../../src/server/permisos/roles-iniciales');
  const { crearFlujosIniciales } = await import('../../src/server/servicios/flujos');
  const { sincronizarConfiguracion } = await import('../../src/server/configuracion/sincronizar');

  const { creadas } = await db.$transaction((tx) => crearEstructuraBase(tx));
  console.info(
    creadas === 0
      ? 'La Dirección Nacional y las direcciones regionales ya existen: no se tocan.'
      : `Se crearon ${creadas} unidades de la estructura base.`,
  );

  // Los roles de sistema traen la sincronización del catálogo de permisos.
  const { creados } = await db.$transaction((tx) => crearRolesDeSistema(tx));
  console.info(
    creados === 0
      ? 'Los roles de sistema ya existen: no se tocan.'
      : `Se crearon ${creados} roles de sistema.`,
  );

  // Los flujos de aprobación (T5.1) usan los roles «Revisor» y «Aprobador».
  const flujos = await db.$transaction((tx) => crearFlujosIniciales(tx));
  console.info(
    flujos.creados === 0
      ? 'Ya hay flujos de aprobación: no se tocan.'
      : `Se crearon ${flujos.creados} flujos de aprobación.`,
  );

  // Lo mismo que copia el servidor al iniciar: agrega lo que falta y no pisa lo que se cambió.
  const configuracion = await db.$transaction((tx) => sincronizarConfiguracion(tx));
  console.info(
    configuracion.creados === 0 && configuracion.actualizados === 0
      ? 'Los catálogos, estados, transiciones y parámetros ya están al día: no se tocan.'
      : `Catálogos, estados, transiciones y parámetros: ${configuracion.creados} filas nuevas y ${configuracion.actualizados} actualizadas.`,
  );

  const nacional = await db.unidadOrganizacional.findFirstOrThrow({
    where: { tipo: 'NACIONAL' },
    select: { id: true },
  });

  const correo = correoAdministrador.trim().toLowerCase();
  const existente = await db.user.findUnique({
    where: { email: correo },
    select: { id: true, esCuentaDemo: true },
  });
  let usuarioId: string;
  if (!existente) {
    ({ id: usuarioId } = await db.$transaction((tx) =>
      crearUsuarioConClave(tx, {
        nombre: 'Administrador de la plataforma',
        correo,
        clave: claveAdministrador,
        unidadPrincipalId: nacional.id,
        esCuentaDemo: true,
      }),
    ));
    console.info(`Se creó la cuenta ${correo}, como cuenta de demostración.`);
  } else if (!existente.esCuentaDemo) {
    usuarioId = existente.id;
    await db.$transaction((tx) => marcarComoCuentaDemo(tx, existente.id));
    console.info(`La cuenta ${correo} ya existía: quedó marcada como cuenta de demostración.`);
  } else {
    usuarioId = existente.id;
    console.info(`La cuenta ${correo} ya existe: no se toca.`);
  }

  const { asignado } = await db.$transaction((tx) =>
    asignarRolDeSistema(tx, {
      usuarioId,
      nombreDeRol: ROL_DEL_ADMINISTRADOR,
      unidadId: nacional.id,
    }),
  );
  console.info(
    asignado
      ? `Se asignó a ${correo} el rol «${ROL_DEL_ADMINISTRADOR}» con alcance nacional.`
      : `La cuenta ${correo} ya tiene el rol «${ROL_DEL_ADMINISTRADOR}» con alcance nacional: no se toca.`,
  );
  await db.$disconnect();
}

sembrar(SEMILLA_ADMINISTRADOR_CORREO, SEMILLA_ADMINISTRADOR_CLAVE).catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});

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
 *   tsx tests/e2e/utilidades/preparar-datos.ts traspaso <sufijo> <clave>
 *   tsx tests/e2e/utilidades/preparar-datos.ts asistente <sufijo> <clave>
 *   tsx tests/e2e/utilidades/preparar-datos.ts entrega <sufijo> <clave> <correo>
 *   tsx tests/e2e/utilidades/preparar-datos.ts soporte <sufijo> <clave>
 *   tsx tests/e2e/utilidades/preparar-datos.ts ticket <correo> <título>
 *   tsx tests/e2e/utilidades/preparar-datos.ts ticket-demo
 *
 * `usuario` crea una cuenta propia de la prueba, para no tocar la cuenta compartida. `enlace`
 * escribe el código del último enlace de recuperación de esa cuenta: hace las veces de abrir el
 * correo, que en el equipo solo se escribe en la consola. `rol` le asigna a la cuenta un rol de
 * sistema con alcance nacional. `catalogos` crea una imputación presupuestaria y una cuenta
 * contable activas, propias de la prueba, para registrar tarjetas. `adquisicion` crea un proveedor
 * con ese RUT y una orden de compra suya, para registrar tarjetas sin crearlos en el formulario.
 * `asignacion` asigna una tarjeta Disponible con el servicio real (T3.2), a nombre de la cuenta.
 * `carga-demo` deja activos los valores de los archivos de carga masiva C-01 y C-02 y la tarjeta
 * GC-DEMO-0001 (docs/09-datos-demo.md), si no existen: los comparten todas las corridas. `traspaso`
 * crea, bajo la Dirección Regional del Biobío, una unidad de origen y una de destino propias de la
 * prueba, una persona de cada una y 27 tarjetas Disponibles en la de origen, más de una página de
 * la lista, para el traspaso de custodia (T3.1). `asistente` crea, bajo la Dirección Regional del
 * Biobío, una unidad propia de la prueba con un centro de responsabilidad, una persona y tres
 * tarjetas Disponibles, para la asignación (T3.2). `entrega` crea, bajo la Dirección Regional del
 * Biobío, una unidad propia de la prueba con un centro de responsabilidad, la persona que entrega, la
 * responsable, que ingresa con esa contraseña, y una asignación «Emitida» de dos tarjetas a su
 * cargo, registrada con el servicio real a nombre de la cuenta, para la entrega y la recepción
 * (T3.3). Escribe el folio de la asignación. `soporte` crea, bajo la Dirección Regional del Biobío,
 * una unidad propia de la prueba con una persona que registra tickets («Responsable de rendición» en
 * esa unidad) y una persona de soporte («Soporte del proveedor» en el Biobío), que ingresan con esa
 * contraseña (T10.1). `ticket` registra con el servicio real, a nombre de la cuenta, un ticket de
 * nivel Medio y escribe su folio. `ticket-demo` deja el caso C-15, el ticket `TKT-DEMO-0001` «En
 * atención» y de nivel Alto (docs/09-datos-demo.md), si no existe: lo comparten todas las corridas.
 */
import { randomBytes } from 'node:crypto';

import { esquemaDeAsignacion } from '../../../src/lib/asignaciones';
import { esquemaDeTicket, NIVELES_DE_TICKET, type NivelDeTicket } from '../../../src/lib/tickets';
import { rutaHija } from '../../../src/lib/unidades';
import type { ContextoDeServicio, DetalleDeEvento } from '../../../src/server/acciones/cliente';
import { registrarEnBitacora } from '../../../src/server/auditoria/bitacora';
import { db } from '../../../src/server/db';
import { cargarContexto } from '../../../src/server/permisos/contexto';
import { crearAsignacion } from '../../../src/server/servicios/asignaciones';
import { asignarRolDeSistema } from '../../../src/server/servicios/roles';
import {
  asignarTicket,
  registrarTicket,
  responderTicket,
} from '../../../src/server/servicios/tickets';
import { crearUsuarioConClave } from '../../../src/server/servicios/usuarios';

/** Proveedor, orden de compra, imputación y cuenta contable de los archivos C-01 y C-02 (docs/09). */
async function adquisicionDemo() {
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
  return {
    proveedorId: proveedor.id,
    origenId: origen.id,
    imputacionId: imputacion.id,
    cuentaContableId: cuenta.id,
  };
}

/** Valores de los archivos C-01 y C-02 y la tarjeta GC-DEMO-0001 del caso C-03 (docs/09). */
async function prepararCargaDemo(): Promise<void> {
  const adquisicion = await adquisicionDemo();
  const registrada = await db.tarjeta.findUnique({ where: { identificador: 'GC-DEMO-0001' } });
  if (registrada) return;
  const biobio = await db.unidadOrganizacional.findUniqueOrThrow({ where: { codigo: 'R08' } });
  await db.$transaction(async (tx) => {
    const tarjeta = await tx.tarjeta.create({
      data: {
        identificador: 'GC-DEMO-0001',
        ...adquisicion,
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

/**
 * Unidades, personas y tarjetas propias de la prueba del traspaso de custodia: `TO-<sufijo>` con 27
 * tarjetas Disponibles (`E2E-<sufijo>-01` a `-27`) y `TD-<sufijo>`, bajo el Biobío.
 */
async function prepararTraspaso(sufijo: string, clave: string): Promise<void> {
  const adquisicion = await adquisicionDemo();
  await db.$transaction(async (tx) => {
    const biobio = await tx.unidadOrganizacional.findUniqueOrThrow({
      where: { codigo: 'R08' },
      select: { id: true, ruta: true, regionCodigo: true },
    });
    const unidad = (codigo: string, nombre: string) =>
      tx.unidadOrganizacional.create({
        data: {
          tipo: 'RESIDENCIA_FAMILIAR',
          codigo,
          nombre,
          padreId: biobio.id,
          regionCodigo: biobio.regionCodigo,
          ruta: rutaHija(biobio.ruta, codigo),
        },
        select: { id: true },
      });
    const origen = await unidad(`TO-${sufijo}`, `Origen de prueba ${sufijo}`);
    const destino = await unidad(`TD-${sufijo}`, `Destino de prueba ${sufijo}`);
    const correo = (rol: string) => `${rol}-${sufijo.toLowerCase()}@ejemplo.cl`;
    await crearUsuarioConClave(tx, {
      nombre: `Entrega ${sufijo}`,
      correo: correo('entrega'),
      clave,
      unidadPrincipalId: origen.id,
    });
    await crearUsuarioConClave(tx, {
      nombre: `Recibe ${sufijo}`,
      correo: correo('recibe'),
      clave,
      unidadPrincipalId: destino.id,
    });
    for (let numero = 1; numero <= 27; numero += 1) {
      const tarjeta = await tx.tarjeta.create({
        data: {
          identificador: `E2E-${sufijo}-${String(numero).padStart(2, '0')}`,
          ...adquisicion,
          montoInicial: 50_000,
          fechaAdquisicion: new Date('2026-11-02T00:00:00.000Z'),
          fechaVencimiento: new Date('2028-12-31T00:00:00.000Z'),
          estado: 'DISPONIBLE',
          unidadCustodiaId: origen.id,
        },
        select: { id: true },
      });
      await tx.movimientoTarjeta.create({
        data: {
          tarjetaId: tarjeta.id,
          tipo: 'REGISTRO',
          estadoNuevo: 'DISPONIBLE',
          unidadDestinoId: origen.id,
          monto: 50_000,
          fecha: new Date(),
        },
      });
    }
  });
}

/**
 * Asigna la tarjeta, Disponible, con el servicio de la plataforma (T3.2), a nombre de la cuenta
 * `correo`, que necesita `asignaciones.crear` sobre la unidad que la custodia. El centro de
 * responsabilidad es uno de prueba de esa misma unidad, así que la custodia no cambia; la responsable
 * es la misma cuenta, de la Dirección Nacional, y la finalidad es «Alimentación». Quedan la
 * asignación con su folio, el movimiento «Asignación» de la tarjeta y los eventos de la bitácora.
 */
async function asignarTarjeta(identificador: string, correo: string): Promise<void> {
  const persona = await db.user.findUniqueOrThrow({
    where: { email: correo },
    select: { id: true },
  });
  const tarjeta = await db.tarjeta.findUniqueOrThrow({
    where: { identificador },
    select: { id: true, unidadCustodia: { select: { id: true, codigo: true } } },
  });
  const unidad = tarjeta.unidadCustodia;
  const centro = await db.centroResponsabilidad.upsert({
    where: { codigo: `CR-E2E-${unidad.codigo}` },
    update: { activo: true },
    create: {
      codigo: `CR-E2E-${unidad.codigo}`,
      nombre: `Centro de prueba de ${unidad.codigo}`,
      unidadId: unidad.id,
    },
    select: { id: true },
  });
  await asignarComo(correo, {
    tarjetas: [tarjeta.id],
    centroId: centro.id,
    responsableId: persona.id,
  });
}

/**
 * Registra con el servicio de la plataforma (T3.2), a nombre de la cuenta `correo`, la asignación de
 * las tarjetas al centro, con la finalidad «Alimentación» y sin beneficiarios, y su evento en la
 * bitácora. Devuelve el folio.
 */
async function asignarComo(
  correo: string,
  asignacion: { tarjetas: readonly string[]; centroId: string; responsableId: string },
): Promise<string> {
  const ahora = new Date();
  const cuenta = await db.user.findUniqueOrThrow({
    where: { email: correo },
    select: { id: true, name: true },
  });
  const persona = { id: cuenta.id, nombre: cuenta.name };
  // Fuera de la transacción: lee dos relaciones a la vez (docs/07, trampas de Prisma 7).
  const usuario = await cargarContexto(db, persona, ahora);
  const finalidad = await db.itemCatalogo.findFirstOrThrow({
    where: { catalogo: { clave: 'FINALIDAD_ASIGNACION' }, codigo: 'ALIMENTACION' },
    select: { id: true },
  });
  const entrada = esquemaDeAsignacion.parse({
    tarjetas: asignacion.tarjetas.map((tarjetaId) => ({ tarjetaId, beneficiario: '' })),
    centroId: asignacion.centroId,
    responsableId: asignacion.responsableId,
    finalidadId: finalidad.id,
    finalidadDetalle: '',
  });
  return db.$transaction(async (tx) => {
    const detalles: DetalleDeEvento[] = [];
    const { folio } = await crearAsignacion(
      entrada,
      { usuario, tx, anotarEvento: (detalle) => detalles.push(detalle) },
      ahora,
    );
    await registrarEnBitacora(
      tx,
      detalles.map((detalle) => ({
        ...detalle,
        fecha: ahora,
        usuario: { id: persona.id, nombre: persona.nombre, rol: usuario.rol },
        modulo: 'asignaciones',
        accion: 'ASIGNAR',
        resultado: 'OK' as const,
        ip: null,
        agenteUsuario: null,
      })),
    );
    return folio;
  });
}

/**
 * Unidad, centro de responsabilidad, persona y tarjetas propias de la prueba del asistente de
 * asignación (T3.2): `AO-<sufijo>` bajo el Biobío, con el centro `CR-<sufijo>`, la persona
 * «Responsable <sufijo>» y tres tarjetas Disponibles (`E2A-<sufijo>-01` a `-03`).
 */
async function prepararAsistente(sufijo: string, clave: string): Promise<void> {
  const adquisicion = await adquisicionDemo();
  await db.$transaction(async (tx) => {
    const biobio = await tx.unidadOrganizacional.findUniqueOrThrow({
      where: { codigo: 'R08' },
      select: { id: true, ruta: true, regionCodigo: true },
    });
    const codigo = `AO-${sufijo}`;
    const unidad = await tx.unidadOrganizacional.create({
      data: {
        tipo: 'RESIDENCIA_FAMILIAR',
        codigo,
        nombre: `Unidad de asignación ${sufijo}`,
        padreId: biobio.id,
        regionCodigo: biobio.regionCodigo,
        ruta: rutaHija(biobio.ruta, codigo),
      },
      select: { id: true },
    });
    await tx.centroResponsabilidad.create({
      data: { codigo: `CR-${sufijo}`, nombre: `Centro de prueba ${sufijo}`, unidadId: unidad.id },
    });
    await crearUsuarioConClave(tx, {
      nombre: `Responsable ${sufijo}`,
      correo: `responsable-${sufijo.toLowerCase()}@ejemplo.cl`,
      clave,
      unidadPrincipalId: unidad.id,
    });
    for (let numero = 1; numero <= 3; numero += 1) {
      const tarjeta = await tx.tarjeta.create({
        data: {
          identificador: `E2A-${sufijo}-${String(numero).padStart(2, '0')}`,
          ...adquisicion,
          montoInicial: 50_000,
          fechaAdquisicion: new Date('2026-11-02T00:00:00.000Z'),
          fechaVencimiento: new Date('2028-12-31T00:00:00.000Z'),
          estado: 'DISPONIBLE',
          unidadCustodiaId: unidad.id,
        },
        select: { id: true },
      });
      await tx.movimientoTarjeta.create({
        data: {
          tarjetaId: tarjeta.id,
          tipo: 'REGISTRO',
          estadoNuevo: 'DISPONIBLE',
          unidadDestinoId: unidad.id,
          monto: 50_000,
          fecha: new Date(),
        },
      });
    }
  });
}

/**
 * Unidad, centro de responsabilidad, personas y asignación propias de la prueba de la entrega y la
 * recepción (T3.3): `EU-<sufijo>` bajo el Biobío, con el centro `CE-<sufijo>`, la persona
 * «Encargada <sufijo>», que entrega, y la responsable «Responsable <sufijo>», que ingresa con
 * `clave`. Sus tarjetas `E2R-<sufijo>-01` y `-02` quedan asignadas a la responsable, en una
 * asignación «Emitida» que registra la cuenta `correo`. Devuelve el folio.
 */
async function prepararEntrega(sufijo: string, clave: string, correo: string): Promise<string> {
  const adquisicion = await adquisicionDemo();
  const { centroId, responsableId, tarjetas } = await db.$transaction(async (tx) => {
    const biobio = await tx.unidadOrganizacional.findUniqueOrThrow({
      where: { codigo: 'R08' },
      select: { id: true, ruta: true, regionCodigo: true },
    });
    const codigo = `EU-${sufijo}`;
    const unidad = await tx.unidadOrganizacional.create({
      data: {
        tipo: 'RESIDENCIA_FAMILIAR',
        codigo,
        nombre: `Unidad de entrega ${sufijo}`,
        padreId: biobio.id,
        regionCodigo: biobio.regionCodigo,
        ruta: rutaHija(biobio.ruta, codigo),
      },
      select: { id: true },
    });
    const centro = await tx.centroResponsabilidad.create({
      data: { codigo: `CE-${sufijo}`, nombre: `Centro de entrega ${sufijo}`, unidadId: unidad.id },
      select: { id: true },
    });
    await crearUsuarioConClave(tx, {
      nombre: `Encargada ${sufijo}`,
      correo: `encargada-${sufijo.toLowerCase()}@ejemplo.cl`,
      clave,
      unidadPrincipalId: unidad.id,
    });
    const responsable = await crearUsuarioConClave(tx, {
      nombre: `Responsable ${sufijo}`,
      correo: `responsable-entrega-${sufijo.toLowerCase()}@ejemplo.cl`,
      clave,
      unidadPrincipalId: unidad.id,
    });
    const creadas: string[] = [];
    for (let numero = 1; numero <= 2; numero += 1) {
      const tarjeta = await tx.tarjeta.create({
        data: {
          identificador: `E2R-${sufijo}-${String(numero).padStart(2, '0')}`,
          ...adquisicion,
          montoInicial: 50_000,
          fechaAdquisicion: new Date('2026-11-02T00:00:00.000Z'),
          fechaVencimiento: new Date('2028-12-31T00:00:00.000Z'),
          estado: 'DISPONIBLE',
          unidadCustodiaId: unidad.id,
        },
        select: { id: true },
      });
      await tx.movimientoTarjeta.create({
        data: {
          tarjetaId: tarjeta.id,
          tipo: 'REGISTRO',
          estadoNuevo: 'DISPONIBLE',
          unidadDestinoId: unidad.id,
          monto: 50_000,
          fecha: new Date(),
        },
      });
      creadas.push(tarjeta.id);
    }
    return { centroId: centro.id, responsableId: responsable.id, tarjetas: creadas };
  });
  return asignarComo(correo, { tarjetas, centroId, responsableId });
}

/**
 * Ejecuta un servicio de la plataforma a nombre de la cuenta `correo`, en una transacción y con sus
 * eventos en la bitácora, como lo hace el cliente de acciones (sin el correo que sigue a la acción).
 */
async function comoLaCuenta<T>(
  correo: string,
  accion: { modulo: string; accion: string },
  servicio: (ctx: ContextoDeServicio, ahora: Date) => Promise<T>,
): Promise<T> {
  const ahora = new Date();
  const cuenta = await db.user.findUniqueOrThrow({
    where: { email: correo },
    select: { id: true, name: true },
  });
  const persona = { id: cuenta.id, nombre: cuenta.name };
  const usuario = await cargarContexto(db, persona, ahora);
  return db.$transaction(async (tx) => {
    const detalles: DetalleDeEvento[] = [];
    const resultado = await servicio(
      { usuario, tx, anotarEvento: (detalle) => detalles.push(detalle) },
      ahora,
    );
    await registrarEnBitacora(
      tx,
      detalles.map((detalle) => ({
        ...detalle,
        fecha: ahora,
        usuario: { id: persona.id, nombre: persona.nombre, rol: usuario.rol },
        ...accion,
        resultado: 'OK' as const,
        ip: null,
        agenteUsuario: null,
      })),
    );
    return resultado;
  });
}

/**
 * Personas propias de la prueba de soporte (T10.1): la unidad `SU-<sufijo>` bajo el Biobío, «Registra
 * <sufijo>», con «Responsable de rendición» en esa unidad, y «Soporte <sufijo>», de la Dirección
 * Regional del Biobío, con «Soporte del proveedor» en el Biobío.
 */
async function prepararSoporte(sufijo: string, clave: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const biobio = await tx.unidadOrganizacional.findUniqueOrThrow({
      where: { codigo: 'R08' },
      select: { id: true, ruta: true, regionCodigo: true },
    });
    const codigo = `SU-${sufijo}`;
    const unidad = await tx.unidadOrganizacional.create({
      data: {
        tipo: 'RESIDENCIA_FAMILIAR',
        codigo,
        nombre: `Unidad de soporte ${sufijo}`,
        padreId: biobio.id,
        regionCodigo: biobio.regionCodigo,
        ruta: rutaHija(biobio.ruta, codigo),
      },
      select: { id: true },
    });
    const registra = await crearUsuarioConClave(tx, {
      nombre: `Registra ${sufijo}`,
      correo: `registra-${sufijo.toLowerCase()}@ejemplo.cl`,
      clave,
      unidadPrincipalId: unidad.id,
    });
    await asignarRolDeSistema(tx, {
      usuarioId: registra.id,
      nombreDeRol: 'Responsable de rendición',
      unidadId: unidad.id,
    });
    const soporte = await crearUsuarioConClave(tx, {
      nombre: `Soporte ${sufijo}`,
      correo: `soporte-${sufijo.toLowerCase()}@ejemplo.cl`,
      clave,
      unidadPrincipalId: biobio.id,
    });
    await asignarRolDeSistema(tx, {
      usuarioId: soporte.id,
      nombreDeRol: 'Soporte del proveedor',
      unidadId: biobio.id,
    });
  });
}

/** Registra con el servicio real, a nombre de la cuenta, un ticket «Error de la plataforma». */
async function registrarTicketComo(
  correo: string,
  ticket: { titulo: string; descripcion: string; nivel: NivelDeTicket; folio?: string },
): Promise<{ id: string; folio: string }> {
  const categoria = await db.itemCatalogo.findFirstOrThrow({
    where: { catalogo: { clave: 'CATEGORIA_TICKET' }, codigo: 'ERROR' },
    select: { id: true },
  });
  const entrada = esquemaDeTicket.parse({ ...ticket, categoriaId: categoria.id });
  return comoLaCuenta(correo, { modulo: 'soporte', accion: 'REGISTRAR' }, (ctx, ahora) =>
    registrarTicket(entrada, ctx, ahora, ticket.folio ? { folio: ticket.folio } : {}),
  );
}

/** Una cuenta propia de los casos preparados, si no existe. Nadie ingresa con ella. */
async function cuentaDelCaso(
  datos: { nombre: string; correo: string; codigoDeUnidad: string },
  nombreDeRol: string,
): Promise<void> {
  const existente = await db.user.findUnique({ where: { email: datos.correo } });
  if (existente) return;
  await db.$transaction(async (tx) => {
    const unidad = await tx.unidadOrganizacional.findUniqueOrThrow({
      where: { codigo: datos.codigoDeUnidad },
      select: { id: true },
    });
    const { id } = await crearUsuarioConClave(tx, {
      nombre: datos.nombre,
      correo: datos.correo,
      clave: `${randomBytes(24).toString('base64url')}Aa1!`,
      unidadPrincipalId: unidad.id,
    });
    await asignarRolDeSistema(tx, { usuarioId: id, nombreDeRol, unidadId: unidad.id });
  });
}

/**
 * Caso C-15 (docs/09-datos-demo.md): el ticket `TKT-DEMO-0001`, de nivel Alto, registrado en el
 * Biobío y «En atención», con su responsable de soporte y una respuesta en su historial. Si ya
 * existe, no cambia nada.
 */
async function prepararTicketDemo(): Promise<void> {
  if (await db.ticket.findUnique({ where: { folio: 'TKT-DEMO-0001' } })) return;
  const registra = {
    nombre: 'Responsable del caso C-15',
    correo: 'caso-c15@ejemplo.cl',
    codigoDeUnidad: 'R08',
  };
  const soporte = {
    nombre: 'Soporte del caso C-15',
    correo: 'soporte-c15@ejemplo.cl',
    codigoDeUnidad: 'NAC',
  };
  await cuentaDelCaso(registra, 'Responsable de rendición');
  await cuentaDelCaso(soporte, 'Soporte del proveedor');
  const ticket = await registrarTicketComo(registra.correo, {
    folio: 'TKT-DEMO-0001',
    titulo: 'El reporte de saldos no termina de cargar',
    descripcion:
      'Desde la mañana, el reporte de saldos por unidad queda cargando y no muestra resultados. Otros reportes funcionan.',
    nivel: 'ALTO',
  });
  const responsable = await db.user.findUniqueOrThrow({
    where: { email: soporte.correo },
    select: { id: true },
  });
  await comoLaCuenta(
    soporte.correo,
    { modulo: 'soporte', accion: 'ASIGNAR_RESPONSABLE' },
    (ctx, ahora) =>
      asignarTicket({ ticketId: ticket.id, version: 0, responsableId: responsable.id }, ctx, ahora),
  );
  await comoLaCuenta(soporte.correo, { modulo: 'soporte', accion: 'RESPONDER' }, (ctx, ahora) =>
    responderTicket(
      {
        ticketId: ticket.id,
        contenido: 'Estamos revisando el reporte. Le avisaremos apenas quede disponible.',
        estado: 'EN_ATENCION',
      },
      ctx,
      ahora,
    ),
  );
}

async function principal([comando, correo, ...resto]: string[]) {
  if (comando === 'carga-demo') {
    await prepararCargaDemo();
    return;
  }
  if (comando === 'ticket-demo') {
    await prepararTicketDemo();
    return;
  }
  if (!correo) throw new Error('Falta el correo o el sufijo');

  if (comando === 'traspaso') {
    const [clave] = resto;
    if (!clave) throw new Error('Falta la contraseña');
    await prepararTraspaso(correo, clave);
    return;
  }

  if (comando === 'asistente') {
    const [clave] = resto;
    if (!clave) throw new Error('Falta la contraseña');
    await prepararAsistente(correo, clave);
    return;
  }

  if (comando === 'entrega') {
    const [clave, cuenta] = resto;
    if (!clave || !cuenta) throw new Error('Falta la contraseña o el correo');
    process.stdout.write(await prepararEntrega(correo, clave, cuenta));
    return;
  }

  if (comando === 'soporte') {
    const [clave] = resto;
    if (!clave) throw new Error('Falta la contraseña');
    await prepararSoporte(correo, clave);
    return;
  }

  if (comando === 'ticket') {
    const [titulo, nivel = 'MEDIO'] = resto;
    if (!titulo) throw new Error('Falta el título');
    if (!(NIVELES_DE_TICKET as readonly string[]).includes(nivel)) {
      throw new Error(`Nivel desconocido: ${nivel}`);
    }
    const { folio } = await registrarTicketComo(correo, {
      titulo,
      descripcion:
        'La pantalla muestra un error al guardar. Ocurre siempre, también al reintentar.',
      nivel: nivel as NivelDeTicket,
    });
    process.stdout.write(folio);
    return;
  }

  if (comando === 'feriado-libre') {
    // Un día sin feriado desde el 1 de enero de ese año, para que la prueba lo agregue (T10.2). Los
    // feriados no se borran: cada corrida toma el siguiente día libre.
    const anio = Number(correo);
    if (!Number.isInteger(anio) || anio < 2030 || anio > 2099) throw new Error('Año inválido');
    const desde = new Date(Date.UTC(anio, 0, 1));
    const tomados = new Set(
      (
        await db.feriado.findMany({ where: { fecha: { gte: desde } }, select: { fecha: true } })
      ).map(({ fecha }) => fecha.toISOString().slice(0, 10)),
    );
    for (
      let dia = desde;
      dia.getUTCFullYear() <= 2100;
      dia = new Date(dia.getTime() + 86_400_000)
    ) {
      const texto = dia.toISOString().slice(0, 10);
      if (!tomados.has(texto)) {
        process.stdout.write(texto);
        return;
      }
    }
    throw new Error('No quedan días sin feriado');
  }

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
    const [cuenta] = resto;
    if (!cuenta) throw new Error('Falta el correo');
    await asignarTarjeta(correo, cuenta);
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

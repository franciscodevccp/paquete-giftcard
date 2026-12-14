/**
 * Datos de prueba para las pruebas de extremo a extremo, en la base del equipo. Lo ejecuta
 * tests/e2e/utilidades/datos.ts con los valores de `.env.example`:
 *
 *   tsx tests/e2e/utilidades/preparar-datos.ts usuario <correo> <clave> [debe-cambiar]
 *   tsx tests/e2e/utilidades/preparar-datos.ts enlace <correo>
 *   tsx tests/e2e/utilidades/preparar-datos.ts rol <correo> <nombre del rol> [código de la unidad]
 *   tsx tests/e2e/utilidades/preparar-datos.ts catalogos <sufijo>
 *   tsx tests/e2e/utilidades/preparar-datos.ts adquisicion <sufijo> <rut>
 *   tsx tests/e2e/utilidades/preparar-datos.ts asignacion <identificador> <correo>
 *   tsx tests/e2e/utilidades/preparar-datos.ts carga-demo
 *   tsx tests/e2e/utilidades/preparar-datos.ts traspaso <sufijo> <clave>
 *   tsx tests/e2e/utilidades/preparar-datos.ts asistente <sufijo> <clave>
 *   tsx tests/e2e/utilidades/preparar-datos.ts entrega <sufijo> <clave> <correo>
 *   tsx tests/e2e/utilidades/preparar-datos.ts reportes <sufijo> <correo>
 *   tsx tests/e2e/utilidades/preparar-datos.ts documentos <sufijo>
 *   tsx tests/e2e/utilidades/preparar-datos.ts alertas <sufijo> <clave>
 *   tsx tests/e2e/utilidades/preparar-datos.ts soporte <sufijo> <clave>
 *   tsx tests/e2e/utilidades/preparar-datos.ts ticket <correo> <título>
 *   tsx tests/e2e/utilidades/preparar-datos.ts ticket-demo
 *   tsx tests/e2e/utilidades/preparar-datos.ts mes-sin-informe <año>
 *   tsx tests/e2e/utilidades/preparar-datos.ts aviso-en-curso <correo> <título>
 *   tsx tests/e2e/utilidades/preparar-datos.ts retirar-aviso <correo> <título>
 *   tsx tests/e2e/utilidades/preparar-datos.ts rendicion <sufijo> <clave>
 *   tsx tests/e2e/utilidades/preparar-datos.ts respaldos <sufijo> <clave>
 *   tsx tests/e2e/utilidades/preparar-datos.ts repositorio <sufijo> <correo>
 *
 * `usuario` crea una cuenta propia de la prueba, para no tocar la cuenta compartida. `enlace`
 * escribe el código del último enlace de recuperación de esa cuenta: hace las veces de abrir el
 * correo, que en el equipo solo se escribe en la consola. `rol` le asigna a la cuenta un rol de
 * sistema con alcance nacional, o sobre la unidad de ese código. `catalogos` crea una imputación
 * presupuestaria y una cuenta contable activas, propias de la prueba, para registrar tarjetas.
 * `adquisicion` crea un proveedor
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
 * (T3.3). Escribe el folio de la asignación. `reportes` crea, bajo la Dirección Regional del
 * Biobío, una unidad propia de la prueba con un centro de responsabilidad, una encargada y cuatro
 * tarjetas, dos de ellas asignadas con el servicio real, y le da a la cuenta el rol «Auditor» solo
 * sobre esa unidad, para que los reportes (T9.2) cuenten solo lo de la prueba. Escribe el folio.
 * `documentos` registra la tarjeta `E2D-<sufijo>`, Disponible en la Dirección Regional del Biobío,
 * para cargarle documentos (T4.1), y escribe en JSON su id y los de los tipos documentales «Boleta»
 * y «Factura». `alertas` crea, bajo la Dirección Regional del Biobío, una unidad propia de la
 * prueba con una tarjeta que vence en 10 días, entregada hoy a una responsable que ingresa con esa
 * contraseña, y corre el motor de alertas, para el centro de alertas y las notificaciones (T7.2).
 * Escribe el identificador de la tarjeta. `soporte` crea, bajo la Dirección Regional del Biobío,
 * una unidad propia de la prueba con una persona que registra tickets («Responsable de rendición»
 * en esa unidad) y una persona de soporte («Soporte del proveedor» en el Biobío), que ingresan con
 * esa contraseña (T10.1). `ticket` registra con el servicio real, a nombre de la cuenta, un ticket
 * de nivel Medio y escribe su folio. `ticket-demo` deja el caso C-15, el ticket `TKT-DEMO-0001` «En
 * atención» y de nivel Alto (docs/09-datos-demo.md), si no existe: lo comparten todas las corridas.
 * `mes-sin-informe` escribe el primer mes sin informe de disponibilidad desde enero de ese año
 * («aaaa-mm»), para que la prueba lo genere (T10.3): los informes no se borran. `aviso-en-curso` deja,
 * a nombre de la cuenta, un aviso de mantención autorizado que empezó hace una hora y termina en dos,
 * y escribe su id. `retirar-aviso` saca de la franja el aviso con ese título, con el servicio real a
 * nombre de la cuenta: lo cancela si está programado o lo finaliza si está en curso.
 * `rendicion` crea, bajo la Dirección Regional del Biobío, una unidad propia de la prueba con un
 * centro de responsabilidad, la encargada que entrega y una responsable («Responsable de rendición»
 * en esa unidad) que ingresa con esa contraseña, y una tarjeta asignada y entregada hoy a su cargo
 * con los servicios reales, para la rendición de gastos (T4.2). Escribe el identificador de la
 * tarjeta. `respaldos` prepara lo mismo que `rendicion` y, a nombre de la responsable, crea la
 * rendición en borrador con un gasto de hoy de $18.990, para adjuntarle respaldos (T4.3). Escribe en
 * JSON el identificador de la tarjeta, el id y el folio de la rendición, y el id del gasto.
 * `repositorio` crea, bajo la Dirección Regional del Biobío, una unidad propia de la prueba con un
 * centro de responsabilidad, una responsable y una tarjeta que la cuenta asigna con el servicio real,
 * y genera el comprobante de la asignación, para el repositorio de documentos (T8.1). Escribe en JSON
 * los datos de la tarjeta y de la asignación y el id del tipo documental «Boleta».
 */
import { randomBytes } from 'node:crypto';

import { esquemaDeAsignacion, esquemaDeEntrega } from '../../../src/lib/asignaciones';
import { diaEnChileComoFecha } from '../../../src/lib/fechas';
import {
  esquemaDeAnulacionDeRendicion,
  esquemaDeGastoNuevo,
  esquemaDeRendicionNueva,
} from '../../../src/lib/rendiciones';
import { esquemaDeTicket, NIVELES_DE_TICKET, type NivelDeTicket } from '../../../src/lib/tickets';
import { rutaHija } from '../../../src/lib/unidades';
import type { ContextoDeServicio, DetalleDeEvento } from '../../../src/server/acciones/cliente';
import { evaluarAlertas } from '../../../src/server/alertas/motor';
import { registrarEnBitacora } from '../../../src/server/auditoria/bitacora';
import { db } from '../../../src/server/db';
import { cargarContexto } from '../../../src/server/permisos/contexto';
import { crearAsignacion } from '../../../src/server/servicios/asignaciones';
import { emitirDocumentosDe } from '../../../src/server/servicios/documentos-generados';
import { registrarEntrega } from '../../../src/server/servicios/entregas';
import { cancelarAviso, finalizarMantencion } from '../../../src/server/servicios/mantenciones';
import {
  agregarGasto,
  anularRendicion,
  crearRendicion,
} from '../../../src/server/servicios/rendiciones';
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
 * Las tarjetas de la prueba de los reportes: su monto, su fecha de adquisición y su vencimiento. La
 * 3 y la 4 se asignan; la 1 y la 2 quedan Disponibles.
 */
const TARJETAS_DE_REPORTES = [
  { monto: 10_000, adquisicion: '2026-10-15', vencimiento: '2028-12-31' },
  { monto: 20_000, adquisicion: '2026-11-05', vencimiento: '2027-06-30' },
  { monto: 30_000, adquisicion: '2026-11-20', vencimiento: '2028-12-31' },
  { monto: 40_000, adquisicion: '2026-11-25', vencimiento: '2028-12-31' },
] as const;

/**
 * Unidad, centro de responsabilidad, persona y tarjetas propias de la prueba de los reportes (T9.2):
 * `RP-<sufijo>` bajo el Biobío, con el centro `CP-<sufijo>`, la encargada «Encargada reportes
 * <sufijo>», que tiene el rol «Encargado regional» sobre la unidad, y las tarjetas `E2P-<sufijo>-01`
 * a `-04`. La encargada asigna la 3 y la 4 a su cargo. La cuenta `correo` recibe el rol «Auditor»
 * solo sobre la unidad. Devuelve el folio de la asignación.
 */
async function prepararReportes(sufijo: string, correo: string): Promise<string> {
  const adquisicion = await adquisicionDemo();
  const codigo = `RP-${sufijo}`;
  const correoDeLaEncargada = `encargada-reportes-${sufijo.toLowerCase()}@ejemplo.cl`;
  const { centroId, encargadaId, tarjetas } = await db.$transaction(async (tx) => {
    const biobio = await tx.unidadOrganizacional.findUniqueOrThrow({
      where: { codigo: 'R08' },
      select: { id: true, ruta: true, regionCodigo: true },
    });
    const unidad = await tx.unidadOrganizacional.create({
      data: {
        tipo: 'RESIDENCIA_FAMILIAR',
        codigo,
        nombre: `Unidad de reportes ${sufijo}`,
        padreId: biobio.id,
        regionCodigo: biobio.regionCodigo,
        ruta: rutaHija(biobio.ruta, codigo),
      },
      select: { id: true },
    });
    const centro = await tx.centroResponsabilidad.create({
      data: { codigo: `CP-${sufijo}`, nombre: `Centro de reportes ${sufijo}`, unidadId: unidad.id },
      select: { id: true },
    });
    const encargada = await crearUsuarioConClave(tx, {
      nombre: `Encargada reportes ${sufijo}`,
      correo: correoDeLaEncargada,
      clave: `clave-de-la-encargada-${sufijo}`,
      unidadPrincipalId: unidad.id,
    });
    await asignarRolDeSistema(tx, {
      usuarioId: encargada.id,
      nombreDeRol: 'Encargado regional',
      unidadId: unidad.id,
    });
    const cuenta = await tx.user.findUniqueOrThrow({
      where: { email: correo },
      select: { id: true },
    });
    await asignarRolDeSistema(tx, {
      usuarioId: cuenta.id,
      nombreDeRol: 'Auditor',
      unidadId: unidad.id,
    });
    const creadas: string[] = [];
    for (const [indice, datos] of TARJETAS_DE_REPORTES.entries()) {
      const tarjeta = await tx.tarjeta.create({
        data: {
          identificador: `E2P-${sufijo}-${String(indice + 1).padStart(2, '0')}`,
          ...adquisicion,
          montoInicial: datos.monto,
          fechaAdquisicion: new Date(`${datos.adquisicion}T00:00:00.000Z`),
          fechaVencimiento: new Date(`${datos.vencimiento}T00:00:00.000Z`),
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
          monto: datos.monto,
          fecha: new Date(),
        },
      });
      creadas.push(tarjeta.id);
    }
    return { centroId: centro.id, encargadaId: encargada.id, tarjetas: creadas };
  });
  return asignarComo(correoDeLaEncargada, {
    tarjetas: tarjetas.slice(2),
    centroId,
    responsableId: encargadaId,
  });
}

/**
 * La tarjeta `E2D-<sufijo>`, Disponible en el Biobío, propia de la prueba del almacén de documentos
 * (T4.1). Devuelve, en JSON, su id y los de los tipos documentales «Boleta» y «Factura».
 */
async function prepararDocumentos(sufijo: string): Promise<string> {
  const adquisicion = await adquisicionDemo();
  const tarjetaId = await db.$transaction(async (tx) => {
    const biobio = await tx.unidadOrganizacional.findUniqueOrThrow({
      where: { codigo: 'R08' },
      select: { id: true },
    });
    const tarjeta = await tx.tarjeta.create({
      data: {
        identificador: `E2D-${sufijo}`,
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
    return tarjeta.id;
  });
  const tipoDocumental = async (codigo: string) => {
    const valor = await db.itemCatalogo.findFirstOrThrow({
      where: { catalogo: { clave: 'TIPO_DOCUMENTAL' }, codigo },
      select: { id: true },
    });
    return valor.id;
  };
  return JSON.stringify({
    tarjetaId,
    boleta: await tipoDocumental('BOLETA'),
    factura: await tipoDocumental('FACTURA'),
  });
}

/**
 * Unidad, personas y tarjeta propias de la prueba de las alertas (T7.2): `AL-<sufijo>` bajo el
 * Biobío, con el centro `CL-<sufijo>`; la «Encargada de alertas <sufijo>», con el rol «Encargado
 * regional» en esa unidad, y la «Responsable de alertas <sufijo>», que ingresa con `clave`, con el
 * rol «Responsable de rendición» en esa unidad. La tarjeta `E2L-<sufijo>` vence en 10 días: la
 * encargada la asigna y la entrega hoy a la responsable, con los servicios reales (T3.2 y T3.3) y sus
 * eventos en la bitácora. Después corre el motor de alertas, como la tarea de cada hora (T7.1): la
 * responsable recibe la notificación de «Tarjeta por vencer». Devuelve el identificador de la
 * tarjeta.
 */
async function prepararAlertas(sufijo: string, clave: string): Promise<string> {
  const adquisicion = await adquisicionDemo();
  const registro = new Date();
  const hoy = diaEnChileComoFecha(registro);
  const identificador = `E2L-${sufijo}`;
  const nombreDeLaEncargada = `Encargada de alertas ${sufijo}`;
  const creados = await db.$transaction(async (tx) => {
    const biobio = await tx.unidadOrganizacional.findUniqueOrThrow({
      where: { codigo: 'R08' },
      select: { id: true, ruta: true, regionCodigo: true },
    });
    const codigo = `AL-${sufijo}`;
    const unidad = await tx.unidadOrganizacional.create({
      data: {
        tipo: 'RESIDENCIA_FAMILIAR',
        codigo,
        nombre: `Unidad de alertas ${sufijo}`,
        padreId: biobio.id,
        regionCodigo: biobio.regionCodigo,
        ruta: rutaHija(biobio.ruta, codigo),
      },
      select: { id: true },
    });
    const centro = await tx.centroResponsabilidad.create({
      data: { codigo: `CL-${sufijo}`, nombre: `Centro de alertas ${sufijo}`, unidadId: unidad.id },
      select: { id: true },
    });
    const encargada = await crearUsuarioConClave(tx, {
      nombre: nombreDeLaEncargada,
      correo: `encargada-alertas-${sufijo.toLowerCase()}@ejemplo.cl`,
      clave,
      unidadPrincipalId: unidad.id,
    });
    const responsable = await crearUsuarioConClave(tx, {
      nombre: `Responsable de alertas ${sufijo}`,
      correo: `responsable-alertas-${sufijo.toLowerCase()}@ejemplo.cl`,
      clave,
      unidadPrincipalId: unidad.id,
    });
    await asignarRolDeSistema(tx, {
      usuarioId: encargada.id,
      nombreDeRol: 'Encargado regional',
      unidadId: unidad.id,
    });
    await asignarRolDeSistema(tx, {
      usuarioId: responsable.id,
      nombreDeRol: 'Responsable de rendición',
      unidadId: unidad.id,
    });
    const tarjeta = await tx.tarjeta.create({
      data: {
        identificador,
        ...adquisicion,
        montoInicial: 50_000,
        fechaAdquisicion: new Date('2026-11-02T00:00:00.000Z'),
        fechaVencimiento: new Date(hoy.getTime() + 10 * 24 * 60 * 60 * 1000),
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
        fecha: registro,
      },
    });
    return {
      centroId: centro.id,
      encargadaId: encargada.id,
      responsableId: responsable.id,
      tarjetaId: tarjeta.id,
    };
  });

  // Los roles rigen desde que se asignaron: el contexto se carga con un instante posterior. Fuera
  // de la transacción, porque lee dos relaciones a la vez (docs/07, trampas de Prisma 7).
  const ahora = new Date();
  const persona = { id: creados.encargadaId, nombre: nombreDeLaEncargada };
  const usuario = await cargarContexto(db, persona, ahora);
  const finalidad = await db.itemCatalogo.findFirstOrThrow({
    where: { catalogo: { clave: 'FINALIDAD_ASIGNACION' }, codigo: 'ALIMENTACION' },
    select: { id: true },
  });
  await db.$transaction(async (tx) => {
    const detalles: { accion: string; detalle: DetalleDeEvento }[] = [];
    const contexto = (accion: string) => ({
      usuario,
      tx,
      anotarEvento: (detalle: DetalleDeEvento) => detalles.push({ accion, detalle }),
    });
    const asignacion = await crearAsignacion(
      esquemaDeAsignacion.parse({
        tarjetas: [{ tarjetaId: creados.tarjetaId, beneficiario: '' }],
        centroId: creados.centroId,
        responsableId: creados.responsableId,
        finalidadId: finalidad.id,
        finalidadDetalle: '',
      }),
      contexto('ASIGNAR'),
      ahora,
    );
    await registrarEntrega(
      esquemaDeEntrega.parse({
        asignacionId: asignacion.id,
        version: 0,
        fechaEntrega: hoy.toISOString().slice(0, 10),
        entregadoPorId: creados.encargadaId,
      }),
      contexto('REGISTRAR_ENTREGA'),
      ahora,
    );
    await registrarEnBitacora(
      tx,
      detalles.map(({ accion, detalle }) => ({
        ...detalle,
        fecha: ahora,
        usuario: { id: persona.id, nombre: persona.nombre, rol: usuario.rol },
        modulo: 'asignaciones',
        accion,
        resultado: 'OK' as const,
        ip: null,
        agenteUsuario: null,
      })),
    );
  });
  // Con el plazo de la tarea de cada hora: recorre todas las tarjetas de la base del equipo.
  await db.$transaction((tx) => evaluarAlertas(tx, new Date()), { timeout: 5 * 60_000 });
  return identificador;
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

const UNA_HORA = 60 * 60 * 1000;

/**
 * Un aviso de mantención ya en curso, autorizado, a nombre de la cuenta (T10.3). La plataforma no
 * publica avisos de una ventana que ya empezó: se inserta como habría quedado al publicarlo dos horas
 * antes, con menos de 48 horas de anticipación y su justificación.
 */
async function prepararAvisoEnCurso(correo: string, titulo: string): Promise<string> {
  const cuenta = await db.user.findUniqueOrThrow({
    where: { email: correo },
    select: { id: true },
  });
  const ahora = Date.now();
  const publicadoEn = new Date(ahora - 2 * UNA_HORA);
  const { id } = await db.avisoMantencion.create({
    data: {
      titulo,
      mensaje: 'La plataforma puede responder con lentitud mientras dura la mantención.',
      publicadoEn,
      publicadoPorId: cuenta.id,
      inicio: new Date(ahora - UNA_HORA),
      fin: new Date(ahora + 2 * UNA_HORA),
      fueraDePlazo: true,
      enHorarioLaboral: false,
      justificacion: 'Mantención de una prueba de extremo a extremo.',
      autorizadaPor: 'Jefatura de TI del Servicio, prueba de extremo a extremo',
      autorizacionRegistradaEn: publicadoEn,
    },
    select: { id: true },
  });
  return id;
}

/** Saca de la franja el aviso vigente con ese título: lo cancela o lo finaliza (T10.3). */
async function retirarAviso(correo: string, titulo: string): Promise<void> {
  const ahora = new Date();
  const aviso = await db.avisoMantencion.findFirst({
    where: { titulo, canceladoEn: null, finalizadaEn: null, fin: { gt: ahora } },
    select: { id: true, version: true, inicio: true },
  });
  if (!aviso) return;
  if (aviso.inicio > ahora) {
    await comoLaCuenta(correo, { modulo: 'soporte', accion: 'CANCELAR_AVISO' }, (ctx) =>
      cancelarAviso(
        {
          id: aviso.id,
          version: aviso.version,
          motivo: 'Lo retira la prueba de extremo a extremo al terminar.',
        },
        ctx,
      ),
    );
    return;
  }
  await comoLaCuenta(correo, { modulo: 'soporte', accion: 'FINALIZAR_MANTENCION' }, (ctx) =>
    finalizarMantencion({ id: aviso.id, version: aviso.version }, ctx),
  );
}

/**
 * Rendición de gastos (T4.2): una tarjeta de $50.000 asignada y entregada hoy a la responsable, en una
 * unidad propia bajo el Biobío, con los servicios reales y sus eventos en la bitácora. Devuelve el
 * identificador de la tarjeta.
 */
async function prepararRendicion(sufijo: string, clave: string): Promise<string> {
  const adquisicion = await adquisicionDemo();
  const registro = new Date();
  const hoy = diaEnChileComoFecha(registro);
  const identificador = `E2R-${sufijo}`;
  const nombreDeLaEncargada = `Encargada de rendiciones ${sufijo}`;
  const creados = await db.$transaction(async (tx) => {
    const biobio = await tx.unidadOrganizacional.findUniqueOrThrow({
      where: { codigo: 'R08' },
      select: { id: true, ruta: true, regionCodigo: true },
    });
    const codigo = `RD-${sufijo}`;
    const unidad = await tx.unidadOrganizacional.create({
      data: {
        tipo: 'RESIDENCIA_FAMILIAR',
        codigo,
        nombre: `Unidad de rendiciones ${sufijo}`,
        padreId: biobio.id,
        regionCodigo: biobio.regionCodigo,
        ruta: rutaHija(biobio.ruta, codigo),
      },
      select: { id: true },
    });
    const centro = await tx.centroResponsabilidad.create({
      data: {
        codigo: `CRD-${sufijo}`,
        nombre: `Centro de rendiciones ${sufijo}`,
        unidadId: unidad.id,
      },
      select: { id: true },
    });
    const encargada = await crearUsuarioConClave(tx, {
      nombre: nombreDeLaEncargada,
      correo: `encargada-rendiciones-${sufijo.toLowerCase()}@ejemplo.cl`,
      clave,
      unidadPrincipalId: unidad.id,
    });
    const responsable = await crearUsuarioConClave(tx, {
      nombre: `Responsable de rendiciones ${sufijo}`,
      correo: `responsable-rendiciones-${sufijo.toLowerCase()}@ejemplo.cl`,
      clave,
      unidadPrincipalId: unidad.id,
    });
    await asignarRolDeSistema(tx, {
      usuarioId: encargada.id,
      nombreDeRol: 'Encargado regional',
      unidadId: unidad.id,
    });
    await asignarRolDeSistema(tx, {
      usuarioId: responsable.id,
      nombreDeRol: 'Responsable de rendición',
      unidadId: unidad.id,
    });
    const tarjeta = await tx.tarjeta.create({
      data: {
        identificador,
        ...adquisicion,
        montoInicial: 50_000,
        fechaAdquisicion: new Date('2026-11-02T00:00:00.000Z'),
        fechaVencimiento: new Date('2027-12-31T00:00:00.000Z'),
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
        fecha: registro,
      },
    });
    return {
      centroId: centro.id,
      encargadaId: encargada.id,
      responsableId: responsable.id,
      tarjetaId: tarjeta.id,
    };
  });

  // Los roles rigen desde que se asignaron: el contexto se carga con un instante posterior. Fuera
  // de la transacción, porque lee dos relaciones a la vez (docs/07, trampas de Prisma 7).
  const ahora = new Date();
  const persona = { id: creados.encargadaId, nombre: nombreDeLaEncargada };
  const usuario = await cargarContexto(db, persona, ahora);
  const finalidad = await db.itemCatalogo.findFirstOrThrow({
    where: { catalogo: { clave: 'FINALIDAD_ASIGNACION' }, codigo: 'ALIMENTACION' },
    select: { id: true },
  });
  await db.$transaction(async (tx) => {
    const detalles: { accion: string; detalle: DetalleDeEvento }[] = [];
    const contexto = (accion: string) => ({
      usuario,
      tx,
      anotarEvento: (detalle: DetalleDeEvento) => detalles.push({ accion, detalle }),
    });
    const asignacion = await crearAsignacion(
      esquemaDeAsignacion.parse({
        tarjetas: [{ tarjetaId: creados.tarjetaId, beneficiario: '' }],
        centroId: creados.centroId,
        responsableId: creados.responsableId,
        finalidadId: finalidad.id,
        finalidadDetalle: '',
      }),
      contexto('ASIGNAR'),
      ahora,
    );
    await registrarEntrega(
      esquemaDeEntrega.parse({
        asignacionId: asignacion.id,
        version: 0,
        fechaEntrega: hoy.toISOString().slice(0, 10),
        entregadoPorId: creados.encargadaId,
      }),
      contexto('REGISTRAR_ENTREGA'),
      ahora,
    );
    await registrarEnBitacora(
      tx,
      detalles.map(({ accion, detalle }) => ({
        ...detalle,
        fecha: ahora,
        usuario: { id: persona.id, nombre: persona.nombre, rol: usuario.rol },
        modulo: 'asignaciones',
        accion,
        resultado: 'OK' as const,
        ip: null,
        agenteUsuario: null,
      })),
    );
  });
  return identificador;
}

/**
 * Lo de `rendicion` y, a nombre de la responsable, su rendición en borrador con un gasto de hoy, como
 * lo registraría ella en la pantalla (T4.2), para adjuntarle respaldos (T4.3).
 */
async function prepararRespaldos(sufijo: string, clave: string): Promise<string> {
  const identificador = await prepararRendicion(sufijo, clave);
  const correo = `responsable-rendiciones-${sufijo.toLowerCase()}@ejemplo.cl`;
  const tarjeta = await db.tarjeta.findUniqueOrThrow({
    where: { identificador },
    select: { id: true },
  });
  const alimentacion = await db.itemCatalogo.findFirstOrThrow({
    where: { catalogo: { clave: 'CATEGORIA_GASTO' }, codigo: 'ALIMENTACION' },
    select: { id: true },
  });
  const rendicion = await comoLaCuenta(
    correo,
    { modulo: 'rendiciones', accion: 'CREAR' },
    (ctx, ahora) =>
      crearRendicion(esquemaDeRendicionNueva.parse({ tarjetaId: tarjeta.id }), ctx, ahora),
  );
  const gasto = await comoLaCuenta(
    correo,
    { modulo: 'rendiciones', accion: 'AGREGAR_GASTO' },
    (ctx, ahora) =>
      agregarGasto(
        esquemaDeGastoNuevo.parse({
          rendicionId: rendicion.id,
          fechaUtilizacion: diaEnChileComoFecha(ahora).toISOString().slice(0, 10),
          descripcion: 'Colaciones para la salida al parque',
          categoriaId: alimentacion.id,
          monto: '18.990',
          tipoDocumento: 'BOLETA',
          numeroDocumento: '004512',
        }),
        ctx,
        ahora,
      ),
  );
  return JSON.stringify({
    tarjeta: identificador,
    rendicionId: rendicion.id,
    folio: rendicion.folio,
    gastoId: gasto.id,
  });
}

/**
 * Lo de `rendicion` y, a nombre de la responsable, dos rendiciones de su tarjeta, como las registraría
 * ella en la pantalla (T4.5): la primera con un gasto de $12.500, anulada con motivo, y la segunda en
 * borrador, con un gasto de $18.990. Devuelve, en JSON, el id y el identificador de la tarjeta y el
 * folio de cada rendición.
 */
async function prepararGastosDeTarjeta(sufijo: string, clave: string): Promise<string> {
  const identificador = await prepararRendicion(sufijo, clave);
  const correo = `responsable-rendiciones-${sufijo.toLowerCase()}@ejemplo.cl`;
  const tarjeta = await db.tarjeta.findUniqueOrThrow({
    where: { identificador },
    select: { id: true },
  });
  const alimentacion = await db.itemCatalogo.findFirstOrThrow({
    where: { catalogo: { clave: 'CATEGORIA_GASTO' }, codigo: 'ALIMENTACION' },
    select: { id: true },
  });
  const crear = () =>
    comoLaCuenta(correo, { modulo: 'rendiciones', accion: 'CREAR' }, (ctx, ahora) =>
      crearRendicion(esquemaDeRendicionNueva.parse({ tarjetaId: tarjeta.id }), ctx, ahora),
    );
  const agregar = (rendicionId: string, descripcion: string, monto: string, numero: string) =>
    comoLaCuenta(correo, { modulo: 'rendiciones', accion: 'AGREGAR_GASTO' }, (ctx, ahora) =>
      agregarGasto(
        esquemaDeGastoNuevo.parse({
          rendicionId,
          fechaUtilizacion: diaEnChileComoFecha(ahora).toISOString().slice(0, 10),
          descripcion,
          categoriaId: alimentacion.id,
          monto,
          tipoDocumento: 'BOLETA',
          numeroDocumento: numero,
        }),
        ctx,
        ahora,
      ),
    );

  const anulada = await crear();
  await agregar(anulada.id, 'Almuerzo de la salida al museo', '12.500', '000871');
  const { version } = await db.rendicion.findUniqueOrThrow({
    where: { id: anulada.id },
    select: { version: true },
  });
  await comoLaCuenta(correo, { modulo: 'rendiciones', accion: 'ANULAR' }, (ctx, ahora) =>
    anularRendicion(
      esquemaDeAnulacionDeRendicion.parse({
        rendicionId: anulada.id,
        version,
        motivo: 'Se creó por error antes de la salida.',
      }),
      ctx,
      ahora,
    ),
  );
  const borrador = await crear();
  await agregar(borrador.id, 'Colaciones para la salida al parque', '18.990', '004512');
  return JSON.stringify({
    tarjetaId: tarjeta.id,
    tarjeta: identificador,
    anulada: anulada.folio,
    borrador: borrador.folio,
  });
}

/**
 * Unidad, centro de responsabilidad, persona y tarjeta propias de la prueba del repositorio de
 * documentos (T8.1): `RY-<sufijo>` bajo el Biobío, con el centro `CY-<sufijo>`, la «Responsable
 * repositorio <sufijo>» y la tarjeta `E2Y-<sufijo>`, que la cuenta `correo` le asigna con el servicio
 * real (T3.2). Después genera el comprobante de la asignación, como cuando se asigna desde la
 * plataforma (T3.4). Devuelve, en JSON, el id y el identificador de la tarjeta, el id y el folio de la
 * asignación y el id del tipo documental «Boleta».
 */
async function prepararRepositorio(sufijo: string, correo: string): Promise<string> {
  const adquisicion = await adquisicionDemo();
  const identificador = `E2Y-${sufijo}`;
  const { tarjetaId, centroId, responsableId } = await db.$transaction(async (tx) => {
    const biobio = await tx.unidadOrganizacional.findUniqueOrThrow({
      where: { codigo: 'R08' },
      select: { id: true, ruta: true, regionCodigo: true },
    });
    const codigo = `RY-${sufijo}`;
    const unidad = await tx.unidadOrganizacional.create({
      data: {
        tipo: 'RESIDENCIA_FAMILIAR',
        codigo,
        nombre: `Unidad del repositorio ${sufijo}`,
        padreId: biobio.id,
        regionCodigo: biobio.regionCodigo,
        ruta: rutaHija(biobio.ruta, codigo),
      },
      select: { id: true },
    });
    const centro = await tx.centroResponsabilidad.create({
      data: {
        codigo: `CY-${sufijo}`,
        nombre: `Centro del repositorio ${sufijo}`,
        unidadId: unidad.id,
      },
      select: { id: true },
    });
    const responsable = await crearUsuarioConClave(tx, {
      nombre: `Responsable repositorio ${sufijo}`,
      correo: `responsable-repositorio-${sufijo.toLowerCase()}@ejemplo.cl`,
      clave: `clave-del-repositorio-${sufijo}`,
      unidadPrincipalId: unidad.id,
    });
    const tarjeta = await tx.tarjeta.create({
      data: {
        identificador,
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
    return { tarjetaId: tarjeta.id, centroId: centro.id, responsableId: responsable.id };
  });
  const folio = await asignarComo(correo, { tarjetas: [tarjetaId], centroId, responsableId });
  const asignacion = await db.asignacion.findUniqueOrThrow({
    where: { folio },
    select: { id: true },
  });
  await emitirDocumentosDe({ asignacionId: asignacion.id, folio });
  const boleta = await db.itemCatalogo.findFirstOrThrow({
    where: { catalogo: { clave: 'TIPO_DOCUMENTAL' }, codigo: 'BOLETA' },
    select: { id: true },
  });
  return JSON.stringify({
    tarjetaId,
    identificador,
    asignacionId: asignacion.id,
    folio,
    boleta: boleta.id,
  });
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

  if (comando === 'documentos') {
    process.stdout.write(await prepararDocumentos(correo));
    return;
  }

  if (comando === 'alertas') {
    const [clave] = resto;
    if (!clave) throw new Error('Falta la contraseña');
    process.stdout.write(await prepararAlertas(correo, clave));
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

  if (comando === 'mes-sin-informe') {
    // Un mes sin informe desde enero de ese año, para que la prueba lo genere (T10.3). Los informes
    // no se borran: cada corrida toma el mes siguiente.
    const anio = Number(correo);
    if (!Number.isInteger(anio) || anio < 2000 || anio > 2020) throw new Error('Año inválido');
    const tomados = new Set(
      (
        await db.informeDisponibilidad.findMany({
          where: { anio: { gte: anio } },
          select: { anio: true, mes: true },
        })
      ).map((informe) => informe.anio * 100 + informe.mes),
    );
    for (let numero = anio * 12; numero < 2025 * 12; numero += 1) {
      const [anioDelMes, mes] = [Math.floor(numero / 12), (numero % 12) + 1];
      if (!tomados.has(anioDelMes * 100 + mes)) {
        process.stdout.write(`${anioDelMes}-${String(mes).padStart(2, '0')}`);
        return;
      }
    }
    throw new Error('No quedan meses sin informe');
  }

  if (comando === 'aviso-en-curso' || comando === 'retirar-aviso') {
    const [titulo] = resto;
    if (!titulo) throw new Error('Falta el título');
    if (comando === 'aviso-en-curso')
      process.stdout.write(await prepararAvisoEnCurso(correo, titulo));
    else await retirarAviso(correo, titulo);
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
    const [nombreDeRol, codigoDeUnidad] = resto;
    if (!nombreDeRol) throw new Error('Falta el rol');
    await db.$transaction(async (tx) => {
      const usuario = await tx.user.findUniqueOrThrow({
        where: { email: correo },
        select: { id: true },
      });
      const unidad = await tx.unidadOrganizacional.findFirstOrThrow({
        where: codigoDeUnidad ? { codigo: codigoDeUnidad } : { tipo: 'NACIONAL' },
        select: { id: true },
      });
      await asignarRolDeSistema(tx, { usuarioId: usuario.id, nombreDeRol, unidadId: unidad.id });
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

  if (comando === 'reportes') {
    const [cuenta] = resto;
    if (!cuenta) throw new Error('Falta el correo');
    process.stdout.write(await prepararReportes(correo, cuenta));
    return;
  }

  if (comando === 'rendicion') {
    const [clave] = resto;
    if (!clave) throw new Error('Falta la contraseña');
    process.stdout.write(await prepararRendicion(correo, clave));
    return;
  }

  if (comando === 'respaldos') {
    const [clave] = resto;
    if (!clave) throw new Error('Falta la contraseña');
    process.stdout.write(await prepararRespaldos(correo, clave));
    return;
  }

  if (comando === 'gastos-de-tarjeta') {
    const [clave] = resto;
    if (!clave) throw new Error('Falta la contraseña');
    process.stdout.write(await prepararGastosDeTarjeta(correo, clave));
    return;
  }

  if (comando === 'repositorio') {
    const [cuenta] = resto;
    if (!cuenta) throw new Error('Falta el correo');
    process.stdout.write(await prepararRepositorio(correo, cuenta));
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

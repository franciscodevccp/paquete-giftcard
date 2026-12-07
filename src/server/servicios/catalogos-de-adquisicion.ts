import { Prisma } from '@/generated/prisma/client';
import {
  etiquetaDeOrigen,
  NOMBRES_DE_TIPO_DE_ORIGEN,
  type CuentaNueva,
  type EdicionDeCuenta,
  type EdicionDeImputacion,
  type EdicionDeOrigen,
  type EdicionDeProveedor,
  type EstadoDeCatalogo,
  type ImputacionNueva,
  type OrigenNuevo,
  type ProveedorNuevo,
} from '@/lib/catalogos-de-adquisicion';
import { formatearRut } from '@/lib/rut';
import { aFechaSinHora, aTextoDeDia } from '@/lib/tarjetas';
import type { ContextoDeServicio } from '@/server/acciones/cliente';
import { ErrorDeConflicto, ErrorDeValidacion, ErrorNoEncontrado } from '@/server/errores';
import { exigirPermiso, exigirPermisoNacional } from '@/server/permisos/verificar';

/**
 * Proveedores, orígenes de adquisición, imputaciones presupuestarias y cuentas contables (C.3, C.4,
 * C.6; docs/04-modelo-de-datos.md, sección 2). Valen para toda la institución: se administran con
 * `admin.catalogos` de alcance nacional. El registro de tarjetas crea además en el momento un
 * proveedor o un origen con `tarjetas.crear` (docs/03-roles-y-permisos.md, «Reglas de alcance»). No
 * se borran: se desactivan, y uno desactivado deja de ofrecerse.
 */

const PERMISO = 'admin.catalogos';
const PERMISO_DEL_REGISTRO = 'tarjetas.crear';

type Cliente = Prisma.TransactionClient;

/** La base rechazó un valor repetido que otra persona guardó al mismo tiempo. */
function esRepetido(error: unknown, campo: string): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    JSON.stringify(error.meta ?? {}).includes(campo)
  );
}

/** Mensaje de un valor repetido: si el otro está desactivado, se puede reactivar en lugar de crear otro. */
function repetido(mensaje: string, activo: boolean): string {
  return activo
    ? mensaje
    : `${mensaje} Está desactivado: se puede reactivar en Administración, Catálogos.`;
}

/** Fecha sin hora como «aaaa-mm-dd», o vacía. */
function diaComoTexto(fecha: Date | null): string {
  return fecha ? aTextoDeDia(fecha) : '';
}

/** Campos que cambiaron, con su valor anterior y el nuevo, para la bitácora. */
function cambios<T extends Record<string, unknown>>(
  antes: T,
  despues: T,
): { antes: Partial<T>; despues: Partial<T> } | null {
  const anteriores: Partial<T> = {};
  const nuevos: Partial<T> = {};
  for (const campo of Object.keys(despues) as (keyof T)[]) {
    if (antes[campo] !== despues[campo]) {
      anteriores[campo] = antes[campo];
      nuevos[campo] = despues[campo];
    }
  }
  return Object.keys(nuevos).length === 0 ? null : { antes: anteriores, despues: nuevos };
}

function exigirVersion(count: number, entidad: string, id: string, version: number): void {
  if (count === 0) throw new ErrorDeConflicto(`${entidad} ${id}, versión ${version}`);
}

// Proveedores (C.4)

const RUT_REPETIDO = 'Ya existe un proveedor con este RUT.';

async function exigirRutLibre(tx: Cliente, rut: string, salvoId?: string): Promise<void> {
  const otro = await tx.proveedor.findUnique({
    where: { rut },
    select: { id: true, activo: true },
  });
  if (otro && otro.id !== salvoId) {
    throw new ErrorDeValidacion({ rut: [repetido(RUT_REPETIDO, otro.activo)] });
  }
}

/** Datos del proveedor como quedan en la bitácora. */
function datosDelProveedor(proveedor: {
  rut: string;
  razonSocial: string;
  nombreFantasia: string | null;
}) {
  return {
    rut: formatearRut(proveedor.rut),
    razonSocial: proveedor.razonSocial,
    nombreFantasia: proveedor.nombreFantasia ?? '',
  };
}

async function insertarProveedor(
  entrada: ProveedorNuevo,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  await exigirRutLibre(ctx.tx, entrada.rut);
  let proveedor: { id: string };
  try {
    proveedor = await ctx.tx.proveedor.create({
      data: {
        rut: entrada.rut,
        razonSocial: entrada.razonSocial,
        nombreFantasia: entrada.nombreFantasia || null,
        creadoPorId: ctx.usuario.id,
      },
      select: { id: true },
    });
  } catch (error) {
    if (esRepetido(error, 'rut')) throw new ErrorDeValidacion({ rut: [RUT_REPETIDO] });
    throw error;
  }

  ctx.anotarEvento({
    descripcion: `Creó el proveedor «${entrada.razonSocial}» (${formatearRut(entrada.rut)})`,
    entidadTipo: 'Proveedor',
    entidadId: proveedor.id,
    entidadFolio: formatearRut(entrada.rut),
    datosDespues: datosDelProveedor({ ...entrada, nombreFantasia: entrada.nombreFantasia || null }),
  });
  return proveedor;
}

export async function crearProveedor(
  entrada: ProveedorNuevo,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  return insertarProveedor(entrada, ctx);
}

/** «Crear proveedor» del registro de tarjetas (docs/06, `/tarjetas/nueva`). */
export async function crearProveedorAlRegistrarTarjeta(
  entrada: ProveedorNuevo,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermiso(ctx.usuario, PERMISO_DEL_REGISTRO);
  return insertarProveedor(entrada, ctx);
}

async function proveedorExistente(ctx: ContextoDeServicio, id: string) {
  const proveedor = await ctx.tx.proveedor.findUnique({ where: { id } });
  if (!proveedor) throw new ErrorNoEncontrado(`Proveedor ${id} inexistente`);
  return proveedor;
}

export async function editarProveedor(
  entrada: EdicionDeProveedor,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  const proveedor = await proveedorExistente(ctx, entrada.id);
  const nuevo = { ...entrada, nombreFantasia: entrada.nombreFantasia || null };
  const diferencia = cambios(datosDelProveedor(proveedor), datosDelProveedor(nuevo));
  if (!diferencia) return { id: proveedor.id };
  if (nuevo.rut !== proveedor.rut) await exigirRutLibre(ctx.tx, nuevo.rut, proveedor.id);

  try {
    const { count } = await ctx.tx.proveedor.updateMany({
      where: { id: proveedor.id, version: entrada.version },
      data: {
        rut: nuevo.rut,
        razonSocial: nuevo.razonSocial,
        nombreFantasia: nuevo.nombreFantasia,
        version: { increment: 1 },
      },
    });
    exigirVersion(count, 'Proveedor', proveedor.id, entrada.version);
  } catch (error) {
    if (esRepetido(error, 'rut')) throw new ErrorDeValidacion({ rut: [RUT_REPETIDO] });
    throw error;
  }

  ctx.anotarEvento({
    descripcion: `Editó el proveedor «${nuevo.razonSocial}» (${formatearRut(nuevo.rut)})`,
    entidadTipo: 'Proveedor',
    entidadId: proveedor.id,
    entidadFolio: formatearRut(nuevo.rut),
    datosAntes: diferencia.antes,
    datosDespues: diferencia.despues,
  });
  return { id: proveedor.id };
}

export async function cambiarEstadoDeProveedor(
  entrada: EstadoDeCatalogo,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  const proveedor = await proveedorExistente(ctx, entrada.id);
  if (proveedor.activo === entrada.activo) return { id: proveedor.id };
  const { count } = await ctx.tx.proveedor.updateMany({
    where: { id: proveedor.id, version: entrada.version },
    data: { activo: entrada.activo, version: { increment: 1 } },
  });
  exigirVersion(count, 'Proveedor', proveedor.id, entrada.version);

  ctx.anotarEvento({
    descripcion: `${entrada.activo ? 'Reactivó' : 'Desactivó'} el proveedor «${proveedor.razonSocial}» (${formatearRut(proveedor.rut)})`,
    entidadTipo: 'Proveedor',
    entidadId: proveedor.id,
    entidadFolio: formatearRut(proveedor.rut),
    datosAntes: { activo: proveedor.activo },
    datosDespues: { activo: entrada.activo },
  });
  return { id: proveedor.id };
}

// Orígenes de adquisición (C.3)

const ORIGEN_REPETIDO = 'Ya existe un origen de este tipo con este número.';

async function exigirOrigenLibre(
  tx: Cliente,
  { tipo, numero }: Pick<OrigenNuevo, 'tipo' | 'numero'>,
  salvoId?: string,
): Promise<void> {
  const otro = await tx.origenAdquisicion.findUnique({
    where: { tipo_numero: { tipo, numero } },
    select: { id: true, activo: true },
  });
  if (otro && otro.id !== salvoId) {
    throw new ErrorDeValidacion({ numero: [repetido(ORIGEN_REPETIDO, otro.activo)] });
  }
}

/**
 * Proveedor del origen, si se indica: activo, o el que el origen ya tenía. Devuelve su razón social
 * para la bitácora.
 */
async function proveedorDelOrigen(
  tx: Cliente,
  proveedorId: string,
  actual?: string | null,
): Promise<string> {
  if (!proveedorId) return '';
  const proveedor = await tx.proveedor.findUnique({
    where: { id: proveedorId },
    select: { razonSocial: true, activo: true },
  });
  if (!proveedor) throw new ErrorDeValidacion({ proveedorId: ['Elija el proveedor de la lista.'] });
  if (!proveedor.activo && proveedorId !== actual) {
    throw new ErrorDeValidacion({ proveedorId: ['El proveedor está desactivado. Elija otro.'] });
  }
  return proveedor.razonSocial;
}

/** Datos del origen como quedan en la bitácora. */
function datosDelOrigen(origen: {
  tipo: OrigenNuevo['tipo'];
  numero: string;
  descripcion: string;
  fecha: string;
  proveedor: string;
  montoTotal: number | null;
}) {
  return {
    tipo: NOMBRES_DE_TIPO_DE_ORIGEN[origen.tipo],
    numero: origen.numero,
    descripcion: origen.descripcion,
    fecha: origen.fecha,
    proveedor: origen.proveedor,
    montoTotal: origen.montoTotal,
  };
}

async function insertarOrigen(
  entrada: OrigenNuevo,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  await exigirOrigenLibre(ctx.tx, entrada);
  const proveedor = await proveedorDelOrigen(ctx.tx, entrada.proveedorId);
  let origen: { id: string };
  try {
    origen = await ctx.tx.origenAdquisicion.create({
      data: {
        tipo: entrada.tipo,
        numero: entrada.numero,
        descripcion: entrada.descripcion || null,
        fecha: entrada.fecha ? aFechaSinHora(entrada.fecha) : null,
        proveedorId: entrada.proveedorId || null,
        montoTotal: entrada.montoTotal,
        creadoPorId: ctx.usuario.id,
      },
      select: { id: true },
    });
  } catch (error) {
    if (esRepetido(error, 'numero')) throw new ErrorDeValidacion({ numero: [ORIGEN_REPETIDO] });
    throw error;
  }

  ctx.anotarEvento({
    descripcion: `Creó el origen de adquisición «${etiquetaDeOrigen(entrada)}»`,
    entidadTipo: 'OrigenAdquisicion',
    entidadId: origen.id,
    entidadFolio: etiquetaDeOrigen(entrada),
    datosDespues: datosDelOrigen({ ...entrada, proveedor }),
  });
  return origen;
}

export async function crearOrigen(
  entrada: OrigenNuevo,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  return insertarOrigen(entrada, ctx);
}

/** «Crear origen» del registro de tarjetas (docs/06, `/tarjetas/nueva`). */
export async function crearOrigenAlRegistrarTarjeta(
  entrada: OrigenNuevo,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermiso(ctx.usuario, PERMISO_DEL_REGISTRO);
  return insertarOrigen(entrada, ctx);
}

async function origenExistente(ctx: ContextoDeServicio, id: string) {
  const origen = await ctx.tx.origenAdquisicion.findUnique({
    where: { id },
    include: { proveedor: { select: { razonSocial: true } } },
  });
  if (!origen) throw new ErrorNoEncontrado(`Origen de adquisición ${id} inexistente`);
  return origen;
}

export async function editarOrigen(
  entrada: EdicionDeOrigen,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  const origen = await origenExistente(ctx, entrada.id);
  const proveedor = await proveedorDelOrigen(ctx.tx, entrada.proveedorId, origen.proveedorId);
  const diferencia = cambios(
    datosDelOrigen({
      tipo: origen.tipo,
      numero: origen.numero,
      descripcion: origen.descripcion ?? '',
      fecha: diaComoTexto(origen.fecha),
      proveedor: origen.proveedor?.razonSocial ?? '',
      montoTotal: origen.montoTotal,
    }),
    datosDelOrigen({ ...entrada, proveedor }),
  );
  if (!diferencia) return { id: origen.id };
  if (entrada.tipo !== origen.tipo || entrada.numero !== origen.numero) {
    await exigirOrigenLibre(ctx.tx, entrada, origen.id);
  }

  try {
    const { count } = await ctx.tx.origenAdquisicion.updateMany({
      where: { id: origen.id, version: entrada.version },
      data: {
        tipo: entrada.tipo,
        numero: entrada.numero,
        descripcion: entrada.descripcion || null,
        fecha: entrada.fecha ? aFechaSinHora(entrada.fecha) : null,
        proveedorId: entrada.proveedorId || null,
        montoTotal: entrada.montoTotal,
        version: { increment: 1 },
      },
    });
    exigirVersion(count, 'Origen de adquisición', origen.id, entrada.version);
  } catch (error) {
    if (esRepetido(error, 'numero')) throw new ErrorDeValidacion({ numero: [ORIGEN_REPETIDO] });
    throw error;
  }

  ctx.anotarEvento({
    descripcion: `Editó el origen de adquisición «${etiquetaDeOrigen(entrada)}»`,
    entidadTipo: 'OrigenAdquisicion',
    entidadId: origen.id,
    entidadFolio: etiquetaDeOrigen(entrada),
    datosAntes: diferencia.antes,
    datosDespues: diferencia.despues,
  });
  return { id: origen.id };
}

export async function cambiarEstadoDeOrigen(
  entrada: EstadoDeCatalogo,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  const origen = await origenExistente(ctx, entrada.id);
  if (origen.activo === entrada.activo) return { id: origen.id };
  const { count } = await ctx.tx.origenAdquisicion.updateMany({
    where: { id: origen.id, version: entrada.version },
    data: { activo: entrada.activo, version: { increment: 1 } },
  });
  exigirVersion(count, 'Origen de adquisición', origen.id, entrada.version);

  ctx.anotarEvento({
    descripcion: `${entrada.activo ? 'Reactivó' : 'Desactivó'} el origen de adquisición «${etiquetaDeOrigen(origen)}»`,
    entidadTipo: 'OrigenAdquisicion',
    entidadId: origen.id,
    entidadFolio: etiquetaDeOrigen(origen),
    datosAntes: { activo: origen.activo },
    datosDespues: { activo: entrada.activo },
  });
  return { id: origen.id };
}

// Imputaciones presupuestarias (C.6)

const IMPUTACION_REPETIDA = 'Ya existe una imputación presupuestaria con este código.';

async function exigirCodigoDeImputacionLibre(
  tx: Cliente,
  codigo: string,
  salvoId?: string,
): Promise<void> {
  const otra = await tx.imputacionPresupuestaria.findUnique({
    where: { codigo },
    select: { id: true, activa: true },
  });
  if (otra && otra.id !== salvoId) {
    throw new ErrorDeValidacion({ codigo: [repetido(IMPUTACION_REPETIDA, otra.activa)] });
  }
}

function datosDeLaImputacion(imputacion: ImputacionNueva) {
  return {
    codigo: imputacion.codigo,
    subtitulo: imputacion.subtitulo,
    item: imputacion.item,
    asignacion: imputacion.asignacion,
    denominacion: imputacion.denominacion,
  };
}

export async function crearImputacion(
  entrada: ImputacionNueva,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  await exigirCodigoDeImputacionLibre(ctx.tx, entrada.codigo);
  let imputacion: { id: string };
  try {
    imputacion = await ctx.tx.imputacionPresupuestaria.create({
      data: { ...datosDeLaImputacion(entrada), creadoPorId: ctx.usuario.id },
      select: { id: true },
    });
  } catch (error) {
    if (esRepetido(error, 'codigo')) throw new ErrorDeValidacion({ codigo: [IMPUTACION_REPETIDA] });
    throw error;
  }

  ctx.anotarEvento({
    descripcion: `Creó la imputación presupuestaria «${entrada.denominacion}» (${entrada.codigo})`,
    entidadTipo: 'ImputacionPresupuestaria',
    entidadId: imputacion.id,
    entidadFolio: entrada.codigo,
    datosDespues: datosDeLaImputacion(entrada),
  });
  return imputacion;
}

async function imputacionExistente(ctx: ContextoDeServicio, id: string) {
  const imputacion = await ctx.tx.imputacionPresupuestaria.findUnique({ where: { id } });
  if (!imputacion) throw new ErrorNoEncontrado(`Imputación presupuestaria ${id} inexistente`);
  return imputacion;
}

export async function editarImputacion(
  entrada: EdicionDeImputacion,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  const imputacion = await imputacionExistente(ctx, entrada.id);
  const diferencia = cambios(datosDeLaImputacion(imputacion), datosDeLaImputacion(entrada));
  if (!diferencia) return { id: imputacion.id };
  if (entrada.codigo !== imputacion.codigo) {
    await exigirCodigoDeImputacionLibre(ctx.tx, entrada.codigo, imputacion.id);
  }

  try {
    const { count } = await ctx.tx.imputacionPresupuestaria.updateMany({
      where: { id: imputacion.id, version: entrada.version },
      data: { ...datosDeLaImputacion(entrada), version: { increment: 1 } },
    });
    exigirVersion(count, 'Imputación presupuestaria', imputacion.id, entrada.version);
  } catch (error) {
    if (esRepetido(error, 'codigo')) throw new ErrorDeValidacion({ codigo: [IMPUTACION_REPETIDA] });
    throw error;
  }

  ctx.anotarEvento({
    descripcion: `Editó la imputación presupuestaria «${entrada.denominacion}» (${entrada.codigo})`,
    entidadTipo: 'ImputacionPresupuestaria',
    entidadId: imputacion.id,
    entidadFolio: entrada.codigo,
    datosAntes: diferencia.antes,
    datosDespues: diferencia.despues,
  });
  return { id: imputacion.id };
}

export async function cambiarEstadoDeImputacion(
  entrada: EstadoDeCatalogo,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  const imputacion = await imputacionExistente(ctx, entrada.id);
  if (imputacion.activa === entrada.activo) return { id: imputacion.id };
  const { count } = await ctx.tx.imputacionPresupuestaria.updateMany({
    where: { id: imputacion.id, version: entrada.version },
    data: { activa: entrada.activo, version: { increment: 1 } },
  });
  exigirVersion(count, 'Imputación presupuestaria', imputacion.id, entrada.version);

  ctx.anotarEvento({
    descripcion: `${entrada.activo ? 'Reactivó' : 'Desactivó'} la imputación presupuestaria «${imputacion.denominacion}» (${imputacion.codigo})`,
    entidadTipo: 'ImputacionPresupuestaria',
    entidadId: imputacion.id,
    entidadFolio: imputacion.codigo,
    datosAntes: { activa: imputacion.activa },
    datosDespues: { activa: entrada.activo },
  });
  return { id: imputacion.id };
}

// Cuentas contables (C.6)

const CUENTA_REPETIDA = 'Ya existe una cuenta contable con este código.';

async function exigirCodigoDeCuentaLibre(
  tx: Cliente,
  codigo: string,
  salvoId?: string,
): Promise<void> {
  const otra = await tx.cuentaContable.findUnique({
    where: { codigo },
    select: { id: true, activa: true },
  });
  if (otra && otra.id !== salvoId) {
    throw new ErrorDeValidacion({ codigo: [repetido(CUENTA_REPETIDA, otra.activa)] });
  }
}

export async function crearCuenta(
  entrada: CuentaNueva,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  await exigirCodigoDeCuentaLibre(ctx.tx, entrada.codigo);
  let cuenta: { id: string };
  try {
    cuenta = await ctx.tx.cuentaContable.create({
      data: { codigo: entrada.codigo, nombre: entrada.nombre, creadoPorId: ctx.usuario.id },
      select: { id: true },
    });
  } catch (error) {
    if (esRepetido(error, 'codigo')) throw new ErrorDeValidacion({ codigo: [CUENTA_REPETIDA] });
    throw error;
  }

  ctx.anotarEvento({
    descripcion: `Creó la cuenta contable «${entrada.nombre}» (${entrada.codigo})`,
    entidadTipo: 'CuentaContable',
    entidadId: cuenta.id,
    entidadFolio: entrada.codigo,
    datosDespues: { codigo: entrada.codigo, nombre: entrada.nombre },
  });
  return cuenta;
}

async function cuentaExistente(ctx: ContextoDeServicio, id: string) {
  const cuenta = await ctx.tx.cuentaContable.findUnique({ where: { id } });
  if (!cuenta) throw new ErrorNoEncontrado(`Cuenta contable ${id} inexistente`);
  return cuenta;
}

export async function editarCuenta(
  entrada: EdicionDeCuenta,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  const cuenta = await cuentaExistente(ctx, entrada.id);
  const diferencia = cambios(
    { codigo: cuenta.codigo, nombre: cuenta.nombre },
    { codigo: entrada.codigo, nombre: entrada.nombre },
  );
  if (!diferencia) return { id: cuenta.id };
  if (entrada.codigo !== cuenta.codigo) {
    await exigirCodigoDeCuentaLibre(ctx.tx, entrada.codigo, cuenta.id);
  }

  try {
    const { count } = await ctx.tx.cuentaContable.updateMany({
      where: { id: cuenta.id, version: entrada.version },
      data: { codigo: entrada.codigo, nombre: entrada.nombre, version: { increment: 1 } },
    });
    exigirVersion(count, 'Cuenta contable', cuenta.id, entrada.version);
  } catch (error) {
    if (esRepetido(error, 'codigo')) throw new ErrorDeValidacion({ codigo: [CUENTA_REPETIDA] });
    throw error;
  }

  ctx.anotarEvento({
    descripcion: `Editó la cuenta contable «${entrada.nombre}» (${entrada.codigo})`,
    entidadTipo: 'CuentaContable',
    entidadId: cuenta.id,
    entidadFolio: entrada.codigo,
    datosAntes: diferencia.antes,
    datosDespues: diferencia.despues,
  });
  return { id: cuenta.id };
}

export async function cambiarEstadoDeCuenta(
  entrada: EstadoDeCatalogo,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  const cuenta = await cuentaExistente(ctx, entrada.id);
  if (cuenta.activa === entrada.activo) return { id: cuenta.id };
  const { count } = await ctx.tx.cuentaContable.updateMany({
    where: { id: cuenta.id, version: entrada.version },
    data: { activa: entrada.activo, version: { increment: 1 } },
  });
  exigirVersion(count, 'Cuenta contable', cuenta.id, entrada.version);

  ctx.anotarEvento({
    descripcion: `${entrada.activo ? 'Reactivó' : 'Desactivó'} la cuenta contable «${cuenta.nombre}» (${cuenta.codigo})`,
    entidadTipo: 'CuentaContable',
    entidadId: cuenta.id,
    entidadFolio: cuenta.codigo,
    datosAntes: { activa: cuenta.activa },
    datosDespues: { activa: entrada.activo },
  });
  return { id: cuenta.id };
}

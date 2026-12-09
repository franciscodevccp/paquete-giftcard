import { Prisma } from '@/generated/prisma/client';
import {
  etiquetaDeOrigen,
  etiquetaDeProveedor,
  NOMBRES_DE_TIPO_DE_ORIGEN,
} from '@/lib/catalogos-de-adquisicion';
import { diaEnChile, type Dia } from '@/lib/fechas';
import { formatearMonto } from '@/lib/formato';
import { saldoDisponible } from '@/lib/saldos';
import {
  aFechaSinHora,
  aTextoDeDia,
  impedimentoParaEditar,
  ESTADOS_SIN_AJUSTE_DE_MONTO,
  type AjusteDeMonto,
  type EdicionDeTarjeta,
  type TarjetaNueva,
} from '@/lib/tarjetas';
import type { ClienteDeTransaccion, ContextoDeServicio } from '@/server/acciones/cliente';
import { etiquetaInicial } from '@/server/configuracion/estados';
import {
  ErrorDeConflicto,
  ErrorDeNegocio,
  ErrorDeValidacion,
  ErrorNoEncontrado,
} from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { exigirAlcance } from '@/server/permisos/verificar';

import { etiquetasDeEstados } from './estados-de-tarjeta';
import { tomarSaldoDeLaTarjeta } from './saldos-de-tarjeta';

/**
 * Registro de tarjetas (C.1, C.3 a C.7; docs/05-reglas-de-negocio.md, sección 1.3). La tarjeta nace
 * Disponible (RN-01), en custodia de la unidad indicada (RN-18), con su identificador normalizado y
 * único (RN-14). Registrarla exige `tarjetas.crear` sobre esa unidad. Nunca se pide ni se guarda la
 * clave, el PIN ni el código de canje (RN-17).
 *
 * Después, sus datos cambian con «Editar» mientras la tarjeta no se asigna, y su monto con «Ajustar
 * monto» desde la primera asignación (C.5, RN-16; supuestos de T2.4).
 */

const PERMISO = 'tarjetas.crear';
const PERMISO_DE_EDICION: ClaveDePermiso = 'tarjetas.editar';
const PERMISO_DE_AJUSTE: ClaveDePermiso = 'tarjetas.ajustar_monto';

/** Estado con que nace toda tarjeta (RN-01). Los cambios siguientes son de la máquina de estados. */
const ESTADO_AL_REGISTRAR = 'DISPONIBLE';

function identificadorRepetido(identificador: string): ErrorDeValidacion {
  return new ErrorDeValidacion({
    identificador: [
      `Ya existe una tarjeta con el identificador ${identificador}. Revise el número: no se aceptan repetidos, aunque cambien las mayúsculas o los espacios.`,
    ],
  });
}

function esIdentificadorRepetido(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    JSON.stringify(error.meta ?? {}).includes('identificador')
  );
}

function comparar(a: Dia, b: Dia): number {
  return a.anio - b.anio || a.mes - b.mes || a.dia - b.dia;
}

function diaDe(texto: string): Dia {
  const fecha = aFechaSinHora(texto);
  return { anio: fecha.getUTCFullYear(), mes: fecha.getUTCMonth() + 1, dia: fecha.getUTCDate() };
}

type ValoresDeCatalogo = Pick<
  TarjetaNueva,
  'proveedorId' | 'origenId' | 'imputacionId' | 'cuentaContableId'
>;

/**
 * Proveedor, origen, imputación y cuenta de una tarjeta: deben existir y estar activos. Un valor
 * desactivado deja de ofrecerse, y el servidor tampoco lo acepta, salvo el que la tarjeta ya tenía
 * al editarla (`actuales`).
 */
async function valoresVigentes(
  ctx: ContextoDeServicio,
  entrada: ValoresDeCatalogo,
  actuales?: ValoresDeCatalogo,
) {
  // Una tras otra: la transacción usa una sola conexión, que no admite consultas simultáneas.
  const proveedor = await ctx.tx.proveedor.findUnique({ where: { id: entrada.proveedorId } });
  const origen = await ctx.tx.origenAdquisicion.findUnique({ where: { id: entrada.origenId } });
  const imputacion = await ctx.tx.imputacionPresupuestaria.findUnique({
    where: { id: entrada.imputacionId },
  });
  const cuenta = await ctx.tx.cuentaContable.findUnique({
    where: { id: entrada.cuentaContableId },
  });
  const errores: Record<string, string[]> = {};
  if (!proveedor) errores.proveedorId = ['Elija el proveedor de la lista.'];
  else if (!proveedor.activo && proveedor.id !== actuales?.proveedorId) {
    errores.proveedorId = ['El proveedor está desactivado. Elija otro.'];
  }
  if (!origen) errores.origenId = ['Elija el origen de la adquisición de la lista.'];
  else if (!origen.activo && origen.id !== actuales?.origenId) {
    errores.origenId = ['El origen de la adquisición está desactivado. Elija otro.'];
  }
  if (!imputacion) errores.imputacionId = ['Elija la imputación presupuestaria de la lista.'];
  else if (!imputacion.activa && imputacion.id !== actuales?.imputacionId) {
    errores.imputacionId = ['La imputación presupuestaria está desactivada. Elija otra.'];
  }
  if (!cuenta) errores.cuentaContableId = ['Elija la cuenta contable de la lista.'];
  else if (!cuenta.activa && cuenta.id !== actuales?.cuentaContableId) {
    errores.cuentaContableId = ['La cuenta contable está desactivada. Elija otra.'];
  }
  if (!proveedor || !origen || !imputacion || !cuenta || Object.keys(errores).length > 0) {
    throw new ErrorDeValidacion(errores);
  }
  return { proveedor, origen, imputacion, cuenta };
}

/**
 * Fechas de la tarjeta, contra el día de hoy en Chile: no se registra una tarjeta adquirida en el
 * futuro ni una que ya venció (supuestos de T2.1). Al editar se revisan solo las fechas que cambian:
 * null es «no se revisa».
 */
function revisarFechas(
  fechas: { adquisicion: string | null; vencimiento: string | null },
  ahora: Date,
): void {
  const hoy = diaEnChile(ahora);
  const errores: Record<string, string[]> = {};
  if (fechas.adquisicion && comparar(diaDe(fechas.adquisicion), hoy) > 0) {
    errores.fechaAdquisicion = ['La fecha de adquisición no puede ser posterior a hoy.'];
  }
  if (fechas.vencimiento && comparar(diaDe(fechas.vencimiento), hoy) < 0) {
    errores.fechaVencimiento = [
      'La tarjeta ya venció: revise la fecha de vencimiento. Una tarjeta vencida no se registra.',
    ];
  }
  if (Object.keys(errores).length > 0) throw new ErrorDeValidacion(errores);
}

/** Registro individual de una tarjeta (C.1). */
export async function registrarTarjeta(
  entrada: TarjetaNueva,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<{ id: string; identificador: string }> {
  const unidad = await ctx.tx.unidadOrganizacional.findUnique({
    where: { id: entrada.unidadCustodiaId },
    select: { id: true, codigo: true, nombre: true, ruta: true, activa: true },
  });
  if (!unidad) throw new ErrorNoEncontrado(`Unidad ${entrada.unidadCustodiaId} inexistente`);
  exigirAlcance(ctx.usuario, PERMISO, unidad.ruta);
  if (!unidad.activa) {
    throw new ErrorDeValidacion({
      unidadCustodiaId: ['La unidad está desactivada. Elija una unidad activa.'],
    });
  }
  const { proveedor, origen, imputacion, cuenta } = await valoresVigentes(ctx, entrada);
  revisarFechas(
    { adquisicion: entrada.fechaAdquisicion, vencimiento: entrada.fechaVencimiento || null },
    ahora,
  );

  const repetida = await ctx.tx.tarjeta.findUnique({
    where: { identificador: entrada.identificador },
    select: { id: true },
  });
  if (repetida) throw identificadorRepetido(entrada.identificador);

  let tarjeta: { id: string; identificador: string };
  try {
    tarjeta = await ctx.tx.tarjeta.create({
      data: {
        identificador: entrada.identificador,
        proveedorId: proveedor.id,
        origenId: origen.id,
        imputacionId: imputacion.id,
        cuentaContableId: cuenta.id,
        montoInicial: entrada.montoInicial,
        fechaAdquisicion: aFechaSinHora(entrada.fechaAdquisicion),
        fechaVencimiento: entrada.fechaVencimiento ? aFechaSinHora(entrada.fechaVencimiento) : null,
        estado: ESTADO_AL_REGISTRAR,
        unidadCustodiaId: unidad.id,
        creadoPorId: ctx.usuario.id,
      },
      select: { id: true, identificador: true },
    });
  } catch (error) {
    if (esIdentificadorRepetido(error)) throw identificadorRepetido(entrada.identificador);
    throw error;
  }

  // Primer movimiento de su historial (C.9): nace Disponible, en custodia de la unidad y con su monto.
  await ctx.tx.movimientoTarjeta.create({
    data: {
      tarjetaId: tarjeta.id,
      tipo: 'REGISTRO',
      estadoNuevo: ESTADO_AL_REGISTRAR,
      unidadDestinoId: unidad.id,
      monto: entrada.montoInicial,
      usuarioId: ctx.usuario.id,
      fecha: ahora,
    },
  });

  ctx.anotarEvento({
    descripcion: `Registró la tarjeta ${tarjeta.identificador}`,
    entidadTipo: 'Tarjeta',
    entidadId: tarjeta.id,
    entidadFolio: tarjeta.identificador,
    datosDespues: {
      identificador: tarjeta.identificador,
      proveedor: etiquetaDeProveedor(proveedor),
      origen: etiquetaDeOrigen(origen),
      tipoDeOrigen: NOMBRES_DE_TIPO_DE_ORIGEN[origen.tipo],
      montoInicial: entrada.montoInicial,
      imputacion: imputacion.codigo,
      cuentaContable: cuenta.codigo,
      fechaAdquisicion: entrada.fechaAdquisicion,
      fechaVencimiento: entrada.fechaVencimiento,
      estado: etiquetaInicial('TARJETA', ESTADO_AL_REGISTRAR),
      unidadCustodia: `${unidad.codigo} · ${unidad.nombre}`,
    },
  });
  return tarjeta;
}

// Edición y ajuste del monto (C.5; docs/05, supuestos de T2.4)

const SELECCION_PARA_CAMBIAR = {
  id: true,
  identificador: true,
  estado: true,
  subestadoId: true,
  version: true,
  montoInicial: true,
  proveedorId: true,
  origenId: true,
  imputacionId: true,
  cuentaContableId: true,
  fechaAdquisicion: true,
  fechaVencimiento: true,
  unidadCustodia: { select: { ruta: true } },
} satisfies Prisma.TarjetaSelect;

type TarjetaPorCambiar = Prisma.TarjetaGetPayload<{ select: typeof SELECCION_PARA_CAMBIAR }>;

export type TarjetaCambiada = { id: string; version: number };

/**
 * Lee la tarjeta, exige el permiso sobre la unidad que la custodia y compara su versión. Fuera del
 * alcance responde «no encontrado», como si no existiera (docs/08-seguridad.md, sección 3).
 */
async function tarjetaPorCambiar(
  ctx: ContextoDeServicio,
  permiso: ClaveDePermiso,
  id: string,
  version: number,
): Promise<TarjetaPorCambiar> {
  const tarjeta = await ctx.tx.tarjeta.findUnique({
    where: { id },
    select: SELECCION_PARA_CAMBIAR,
  });
  if (!tarjeta) throw new ErrorNoEncontrado(`Tarjeta ${id} inexistente`);
  exigirAlcance(ctx.usuario, permiso, tarjeta.unidadCustodia.ruta);
  if (tarjeta.version !== version) throw new ErrorDeConflicto(`Tarjeta ${id}, versión ${version}`);
  return tarjeta;
}

/** Una tarjeta fue asignada si tiene un movimiento «Asignación» (supuesto de T2.4). */
export async function fueAsignada(tx: ClienteDeTransaccion, tarjetaId: string): Promise<boolean> {
  const asignacion = await tx.movimientoTarjeta.findFirst({
    where: { tarjetaId, tipo: 'ASIGNACION' },
    select: { id: true },
  });
  return asignacion !== null;
}

async function etiquetaDelEstado(tx: ClienteDeTransaccion, estado: string): Promise<string> {
  const etiquetas = await etiquetasDeEstados(tx);
  return etiquetas.get(estado) ?? estado;
}

/** Guarda el cambio si nadie cambió la tarjeta desde que se leyó: compara y aumenta la versión. */
async function guardarCambio(
  ctx: ContextoDeServicio,
  tarjeta: TarjetaPorCambiar,
  datos: Prisma.TarjetaUncheckedUpdateManyInput,
): Promise<void> {
  let cambiadas: number;
  try {
    const { count } = await ctx.tx.tarjeta.updateMany({
      where: { id: tarjeta.id, version: tarjeta.version },
      data: { ...datos, version: { increment: 1 } },
    });
    cambiadas = count;
  } catch (error) {
    if (esIdentificadorRepetido(error) && typeof datos.identificador === 'string') {
      throw identificadorRepetido(datos.identificador);
    }
    throw error;
  }
  if (cambiadas === 0) {
    throw new ErrorDeConflicto(`Tarjeta ${tarjeta.id}, versión ${tarjeta.version}`);
  }
}

/** Movimiento «Ajuste de monto» (C.9): el monto nuevo y el anterior. El estado no cambia. */
async function registrarAjusteDeMonto(
  ctx: ContextoDeServicio,
  tarjeta: TarjetaPorCambiar,
  montoNuevo: number,
  detalle: string,
  ahora: Date,
): Promise<void> {
  await ctx.tx.movimientoTarjeta.create({
    data: {
      tarjetaId: tarjeta.id,
      tipo: 'AJUSTE_MONTO',
      estadoAnterior: tarjeta.estado,
      estadoNuevo: tarjeta.estado,
      subestadoId: tarjeta.subestadoId,
      monto: montoNuevo,
      montoAnterior: tarjeta.montoInicial,
      detalle,
      usuarioId: ctx.usuario.id,
      fecha: ahora,
    },
  });
}

/** Lo que muestra la bitácora de cada dato del registro que cambió. */
type DatoCambiado = { campo: string; antes: unknown; despues: unknown };

/** Detalle que registra el movimiento de un monto cambiado con «Editar». */
const MONTO_CORREGIDO_AL_EDITAR =
  'Corrección de los datos del registro, antes de la primera asignación.';

/**
 * «Editar» (C.5): corrige los datos del registro de una tarjeta Disponible o Bloqueada que nunca fue
 * asignada, con las reglas del registro. La unidad que custodia no cambia aquí: cambia con el
 * traspaso de custodia (T3.1). Si cambia el monto, queda su movimiento «Ajuste de monto».
 */
export async function editarTarjeta(
  entrada: EdicionDeTarjeta,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<TarjetaCambiada> {
  const tarjeta = await tarjetaPorCambiar(
    ctx,
    PERMISO_DE_EDICION,
    entrada.tarjetaId,
    entrada.version,
  );
  const impedimento = impedimentoParaEditar({
    estado: tarjeta.estado,
    etiquetaDelEstado: await etiquetaDelEstado(ctx.tx, tarjeta.estado),
    fueAsignada: await fueAsignada(ctx.tx, tarjeta.id),
  });
  if (impedimento) throw new ErrorDeNegocio(impedimento);

  const valores = await valoresVigentes(ctx, entrada, tarjeta);
  const adquisicion = aTextoDeDia(tarjeta.fechaAdquisicion);
  const vencimiento = tarjeta.fechaVencimiento ? aTextoDeDia(tarjeta.fechaVencimiento) : '';
  revisarFechas(
    {
      adquisicion: entrada.fechaAdquisicion !== adquisicion ? entrada.fechaAdquisicion : null,
      vencimiento:
        entrada.fechaVencimiento !== vencimiento && entrada.fechaVencimiento !== ''
          ? entrada.fechaVencimiento
          : null,
    },
    ahora,
  );

  const datos: Prisma.TarjetaUncheckedUpdateManyInput = {};
  const cambios: DatoCambiado[] = [];
  if (entrada.identificador !== tarjeta.identificador) {
    const repetida = await ctx.tx.tarjeta.findUnique({
      where: { identificador: entrada.identificador },
      select: { id: true },
    });
    if (repetida) throw identificadorRepetido(entrada.identificador);
    datos.identificador = entrada.identificador;
    cambios.push({
      campo: 'identificador',
      antes: tarjeta.identificador,
      despues: entrada.identificador,
    });
  }
  if (valores.proveedor.id !== tarjeta.proveedorId) {
    const anterior = await ctx.tx.proveedor.findUniqueOrThrow({
      where: { id: tarjeta.proveedorId },
    });
    datos.proveedorId = valores.proveedor.id;
    cambios.push({
      campo: 'proveedor',
      antes: etiquetaDeProveedor(anterior),
      despues: etiquetaDeProveedor(valores.proveedor),
    });
  }
  if (valores.origen.id !== tarjeta.origenId) {
    const anterior = await ctx.tx.origenAdquisicion.findUniqueOrThrow({
      where: { id: tarjeta.origenId },
    });
    datos.origenId = valores.origen.id;
    cambios.push({
      campo: 'origen',
      antes: etiquetaDeOrigen(anterior),
      despues: etiquetaDeOrigen(valores.origen),
    });
  }
  if (entrada.montoInicial !== tarjeta.montoInicial) {
    datos.montoInicial = entrada.montoInicial;
    cambios.push({
      campo: 'montoInicial',
      antes: tarjeta.montoInicial,
      despues: entrada.montoInicial,
    });
  }
  if (valores.imputacion.id !== tarjeta.imputacionId) {
    const anterior = await ctx.tx.imputacionPresupuestaria.findUniqueOrThrow({
      where: { id: tarjeta.imputacionId },
      select: { codigo: true },
    });
    datos.imputacionId = valores.imputacion.id;
    cambios.push({
      campo: 'imputacion',
      antes: anterior.codigo,
      despues: valores.imputacion.codigo,
    });
  }
  if (valores.cuenta.id !== tarjeta.cuentaContableId) {
    const anterior = await ctx.tx.cuentaContable.findUniqueOrThrow({
      where: { id: tarjeta.cuentaContableId },
      select: { codigo: true },
    });
    datos.cuentaContableId = valores.cuenta.id;
    cambios.push({
      campo: 'cuentaContable',
      antes: anterior.codigo,
      despues: valores.cuenta.codigo,
    });
  }
  if (entrada.fechaAdquisicion !== adquisicion) {
    datos.fechaAdquisicion = aFechaSinHora(entrada.fechaAdquisicion);
    cambios.push({
      campo: 'fechaAdquisicion',
      antes: adquisicion,
      despues: entrada.fechaAdquisicion,
    });
  }
  if (entrada.fechaVencimiento !== vencimiento) {
    datos.fechaVencimiento = entrada.fechaVencimiento
      ? aFechaSinHora(entrada.fechaVencimiento)
      : null;
    cambios.push({
      campo: 'fechaVencimiento',
      antes: vencimiento,
      despues: entrada.fechaVencimiento,
    });
  }
  if (cambios.length === 0) {
    throw new ErrorDeNegocio('No hay cambios que guardar: los datos son los mismos de la tarjeta.');
  }

  await guardarCambio(ctx, tarjeta, datos);
  if (entrada.montoInicial !== tarjeta.montoInicial) {
    await registrarAjusteDeMonto(
      ctx,
      tarjeta,
      entrada.montoInicial,
      MONTO_CORREGIDO_AL_EDITAR,
      ahora,
    );
  }

  ctx.anotarEvento({
    descripcion:
      entrada.identificador === tarjeta.identificador
        ? `Editó la tarjeta ${tarjeta.identificador}`
        : `Editó la tarjeta ${tarjeta.identificador}, ahora ${entrada.identificador}`,
    entidadTipo: 'Tarjeta',
    entidadId: tarjeta.id,
    entidadFolio: entrada.identificador,
    datosAntes: Object.fromEntries(cambios.map((cambio) => [cambio.campo, cambio.antes])),
    datosDespues: Object.fromEntries(cambios.map((cambio) => [cambio.campo, cambio.despues])),
  });
  return { id: tarjeta.id, version: tarjeta.version + 1 };
}

/**
 * «Ajustar monto» (C.5, RN-16): después de la primera asignación, el monto asignado solo cambia así,
 * con motivo escrito y su permiso, salvo si la tarjeta está Anulada, Cerrada, Reemitida o
 * Reintegrada. Desde T4.4, con la tarjeta tomada, el monto nuevo no deja el saldo disponible bajo
 * cero (RN-69): no es menor que el total de sus gastos vigentes.
 */
export async function ajustarMontoDeTarjeta(
  entrada: AjusteDeMonto,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<TarjetaCambiada> {
  const tarjeta = await tarjetaPorCambiar(
    ctx,
    PERMISO_DE_AJUSTE,
    entrada.tarjetaId,
    entrada.version,
  );
  if (ESTADOS_SIN_AJUSTE_DE_MONTO.includes(tarjeta.estado)) {
    const etiqueta = await etiquetaDelEstado(ctx.tx, tarjeta.estado);
    throw new ErrorDeNegocio(`El monto de una tarjeta «${etiqueta}» ya no se ajusta.`);
  }
  if (!(await fueAsignada(ctx.tx, tarjeta.id))) {
    throw new ErrorDeNegocio('La tarjeta todavía no se asigna: su monto se corrige con «Editar».');
  }
  if (entrada.montoNuevo === tarjeta.montoInicial) {
    throw new ErrorDeValidacion({
      montoNuevo: [
        `El monto asignado ya es ${formatearMonto(tarjeta.montoInicial)}. Escriba el monto nuevo.`,
      ],
    });
  }
  const { totalGastado } = await tomarSaldoDeLaTarjeta(ctx.tx, tarjeta.id);
  if (saldoDisponible({ montoInicial: entrada.montoNuevo, totalGastado }) < 0) {
    throw new ErrorDeValidacion({
      montoNuevo: [
        `Los gastos de la tarjeta suman ${formatearMonto(totalGastado)}: el monto asignado no puede ser menor, porque dejaría el saldo disponible bajo cero.`,
      ],
    });
  }

  await guardarCambio(ctx, tarjeta, { montoInicial: entrada.montoNuevo });
  await registrarAjusteDeMonto(ctx, tarjeta, entrada.montoNuevo, entrada.detalle, ahora);

  ctx.anotarEvento({
    descripcion: `Ajustó el monto de la tarjeta ${tarjeta.identificador} de ${formatearMonto(tarjeta.montoInicial)} a ${formatearMonto(entrada.montoNuevo)}`,
    entidadTipo: 'Tarjeta',
    entidadId: tarjeta.id,
    entidadFolio: tarjeta.identificador,
    datosAntes: { montoInicial: tarjeta.montoInicial },
    datosDespues: { montoInicial: entrada.montoNuevo, motivo: entrada.detalle },
  });
  return { id: tarjeta.id, version: tarjeta.version + 1 };
}

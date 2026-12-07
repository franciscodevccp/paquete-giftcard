import { Prisma } from '@/generated/prisma/client';
import {
  etiquetaDeOrigen,
  etiquetaDeProveedor,
  NOMBRES_DE_TIPO_DE_ORIGEN,
} from '@/lib/catalogos-de-adquisicion';
import { diaEnChile, type Dia } from '@/lib/fechas';
import { aFechaSinHora, type TarjetaNueva } from '@/lib/tarjetas';
import type { ContextoDeServicio } from '@/server/acciones/cliente';
import { etiquetaInicial } from '@/server/configuracion/estados';
import { ErrorDeValidacion, ErrorNoEncontrado } from '@/server/errores';
import { exigirAlcance } from '@/server/permisos/verificar';

/**
 * Registro de tarjetas (C.1, C.3 a C.7; docs/05-reglas-de-negocio.md, sección 1.3). La tarjeta nace
 * Disponible (RN-01), en custodia de la unidad indicada (RN-18), con su identificador normalizado y
 * único (RN-14). Registrarla exige `tarjetas.crear` sobre esa unidad. Nunca se pide ni se guarda la
 * clave, el PIN ni el código de canje (RN-17).
 */

const PERMISO = 'tarjetas.crear';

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

/**
 * Proveedor, origen, imputación y cuenta de una tarjeta nueva: deben existir y estar activos. Un
 * valor desactivado deja de ofrecerse, y el servidor tampoco lo acepta.
 */
async function valoresVigentes(ctx: ContextoDeServicio, entrada: TarjetaNueva) {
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
  else if (!proveedor.activo) {
    errores.proveedorId = ['El proveedor está desactivado. Elija otro.'];
  }
  if (!origen) errores.origenId = ['Elija el origen de la adquisición de la lista.'];
  else if (!origen.activo) {
    errores.origenId = ['El origen de la adquisición está desactivado. Elija otro.'];
  }
  if (!imputacion) errores.imputacionId = ['Elija la imputación presupuestaria de la lista.'];
  else if (!imputacion.activa) {
    errores.imputacionId = ['La imputación presupuestaria está desactivada. Elija otra.'];
  }
  if (!cuenta) errores.cuentaContableId = ['Elija la cuenta contable de la lista.'];
  else if (!cuenta.activa) {
    errores.cuentaContableId = ['La cuenta contable está desactivada. Elija otra.'];
  }
  if (!proveedor || !origen || !imputacion || !cuenta || Object.keys(errores).length > 0) {
    throw new ErrorDeValidacion(errores);
  }
  return { proveedor, origen, imputacion, cuenta };
}

/**
 * Fechas de la tarjeta, contra el día de hoy en Chile: no se registra una tarjeta adquirida en el
 * futuro ni una que ya venció (supuestos de T2.1).
 */
function revisarFechas(entrada: TarjetaNueva, ahora: Date): void {
  const hoy = diaEnChile(ahora);
  const errores: Record<string, string[]> = {};
  if (comparar(diaDe(entrada.fechaAdquisicion), hoy) > 0) {
    errores.fechaAdquisicion = ['La fecha de adquisición no puede ser posterior a hoy.'];
  }
  if (entrada.fechaVencimiento && comparar(diaDe(entrada.fechaVencimiento), hoy) < 0) {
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
  revisarFechas(entrada, ahora);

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

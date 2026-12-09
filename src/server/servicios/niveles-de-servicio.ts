import { diaEnChileComoFecha, leerDia } from '@/lib/fechas';
import { formatearFechaCalendario } from '@/lib/formato';
import {
  textoDelPlazo,
  type EdicionDeFeriado,
  type EdicionDeNivelDeServicio,
  type EstadoDeFeriado,
  type FeriadoNuevo,
  type Plazo,
} from '@/lib/niveles-de-servicio';
import { nombreDelNivel, type NivelDeTicket } from '@/lib/tickets';
import type { ClienteDeTransaccion, ContextoDeServicio } from '@/server/acciones/cliente';
import { NIVELES_DE_SERVICIO_INICIALES } from '@/server/configuracion/niveles-de-servicio';
import { vencimiento, type Calendario } from '@/server/dias-habiles';
import { ErrorDeConflicto, ErrorDeValidacion, ErrorNoEncontrado } from '@/server/errores';
import { leerParametros } from '@/server/parametros';
import { exigirPermisoNacional } from '@/server/permisos/verificar';

/**
 * Niveles de servicio y feriados de soporte (K.8, K.10 a K.13; RN-116 a RN-118; supuestos de T10.2
 * en docs/05-reglas-de-negocio.md, sección 9). Valen para toda la institución: cambiarlos exige
 * `admin.parametros` con alcance nacional, como los parámetros. Un cambio rige para los plazos que se
 * calculen después: los vencimientos ya calculados no se mueven.
 */

const PERMISO = 'admin.parametros';

// Cálculo de los vencimientos de un ticket

/** El horario de atención y los feriados activos desde el día de `desde`, en Chile (RN-117). */
export async function calendarioDeAtencion(
  tx: ClienteDeTransaccion,
  desde: Date,
): Promise<Calendario> {
  const horario = await leerParametros(['soporte.horario_inicio', 'soporte.horario_fin'], tx);
  const feriados = await tx.feriado.findMany({
    where: { activo: true, fecha: { gte: diaEnChileComoFecha(desde) } },
    select: { fecha: true },
  });
  return {
    inicio: horario['soporte.horario_inicio'],
    fin: horario['soporte.horario_fin'],
    feriados: new Set(feriados.map(({ fecha }) => fecha.toISOString().slice(0, 10))),
  };
}

/** Los plazos vigentes de un nivel; los de las bases si la tabla todavía no tiene la fila. */
export async function plazosDelNivel(
  tx: ClienteDeTransaccion,
  nivel: NivelDeTicket,
): Promise<{ respuesta: Plazo; solucion: Plazo }> {
  const fila = await tx.slaNivel.findUnique({ where: { nivel } });
  if (!fila) return NIVELES_DE_SERVICIO_INICIALES[nivel];
  return {
    respuesta: { cantidad: fila.respuestaCantidad, unidad: fila.respuestaUnidad },
    solucion: { cantidad: fila.solucionCantidad, unidad: fila.solucionUnidad },
  };
}

/** Los vencimientos y los plazos con que se calcularon, como los guarda el ticket. */
export type VencimientosDelTicket = {
  respuestaVenceEn: Date;
  respuestaPlazoCantidad: number;
  respuestaPlazoUnidad: Plazo['unidad'];
  solucionVenceEn: Date;
  solucionPlazoCantidad: number;
  solucionPlazoUnidad: Plazo['unidad'];
};

/**
 * Vencimientos de respuesta y de solución de un ticket de `nivel` que se registró en `registradoEn`
 * (RN-116, RN-118), con la tabla de niveles, el horario y los feriados vigentes.
 */
export async function vencimientosDelTicket(
  tx: ClienteDeTransaccion,
  nivel: NivelDeTicket,
  registradoEn: Date,
): Promise<VencimientosDelTicket> {
  const plazos = await plazosDelNivel(tx, nivel);
  const calendario = await calendarioDeAtencion(tx, registradoEn);
  const respuestaVenceEn = vencimiento(registradoEn, plazos.respuesta, calendario);
  // La solución no vence antes que la respuesta. Con la respuesta en días y la solución en las mismas
  // horas, un plazo que parte a la apertura llegaría al cierre del día anterior: el mismo momento de
  // atención, pero antes en el reloj.
  const solucionVenceEn = new Date(
    Math.max(
      respuestaVenceEn.getTime(),
      vencimiento(registradoEn, plazos.solucion, calendario).getTime(),
    ),
  );
  return {
    respuestaVenceEn,
    respuestaPlazoCantidad: plazos.respuesta.cantidad,
    respuestaPlazoUnidad: plazos.respuesta.unidad,
    solucionVenceEn,
    solucionPlazoCantidad: plazos.solucion.cantidad,
    solucionPlazoUnidad: plazos.solucion.unidad,
  };
}

// Tabla de niveles de servicio

/** Minutos desde la medianoche de una hora «hh:mm». */
function minutos(hora: string): number {
  const [horas = 0, minutosDeLaHora = 0] = hora.split(':').map(Number);
  return horas * 60 + minutosDeLaHora;
}

/**
 * «Editar» los plazos de un nivel (K.10 a K.13; RN-116). Supuesto de T10.2: la solución no vence
 * antes que la respuesta; un día hábil vale las horas del horario de atención vigente.
 */
export async function editarNivelDeServicio(
  entrada: EdicionDeNivelDeServicio,
  ctx: ContextoDeServicio,
): Promise<{ nivel: NivelDeTicket }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  const fila = await ctx.tx.slaNivel.findUnique({ where: { nivel: entrada.nivel } });
  if (!fila) throw new ErrorNoEncontrado(`Nivel de servicio ${entrada.nivel} inexistente`);

  const respuesta: Plazo = { cantidad: entrada.respuestaCantidad, unidad: entrada.respuestaUnidad };
  const solucion: Plazo = { cantidad: entrada.solucionCantidad, unidad: entrada.solucionUnidad };
  const horario = await leerParametros(['soporte.horario_inicio', 'soporte.horario_fin'], ctx.tx);
  const horasDeUnDia =
    (minutos(horario['soporte.horario_fin']) - minutos(horario['soporte.horario_inicio'])) / 60;
  const enHoras = ({ cantidad, unidad }: Plazo) =>
    unidad === 'HORAS_HABILES' ? cantidad : cantidad * horasDeUnDia;
  if (enHoras(solucion) < enHoras(respuesta)) {
    throw new ErrorDeValidacion({
      solucionCantidad: ['La solución no puede vencer antes que la respuesta.'],
    });
  }

  const antes = {
    respuesta: textoDelPlazo({ cantidad: fila.respuestaCantidad, unidad: fila.respuestaUnidad }),
    solucion: textoDelPlazo({ cantidad: fila.solucionCantidad, unidad: fila.solucionUnidad }),
  };
  const despues = { respuesta: textoDelPlazo(respuesta), solucion: textoDelPlazo(solucion) };
  if (antes.respuesta === despues.respuesta && antes.solucion === despues.solucion) {
    return { nivel: entrada.nivel };
  }

  const { count } = await ctx.tx.slaNivel.updateMany({
    where: { nivel: entrada.nivel, version: entrada.version },
    data: {
      respuestaCantidad: respuesta.cantidad,
      respuestaUnidad: respuesta.unidad,
      solucionCantidad: solucion.cantidad,
      solucionUnidad: solucion.unidad,
      version: { increment: 1 },
      actualizadoPorId: ctx.usuario.id,
      actualizadoEn: new Date(),
    },
  });
  if (count === 0) {
    throw new ErrorDeConflicto(`Nivel de servicio ${entrada.nivel}, versión ${entrada.version}`);
  }

  const nombre = nombreDelNivel(entrada.nivel);
  ctx.anotarEvento({
    descripcion: `Cambió los plazos del nivel ${nombre}: respuesta en ${despues.respuesta} y solución en ${despues.solucion}`,
    entidadTipo: 'NivelDeServicio',
    entidadId: entrada.nivel,
    entidadFolio: nombre,
    datosAntes: antes,
    datosDespues: despues,
  });
  return { nivel: entrada.nivel };
}

// Feriados

/** La fecha de un feriado como la guarda la columna de fecha: medianoche UTC. */
function fechaDelDia(texto: string): Date {
  const dia = leerDia(texto);
  if (!dia) throw new ErrorDeValidacion({ fecha: ['Elija la fecha del feriado.'] });
  return new Date(Date.UTC(dia.anio, dia.mes - 1, dia.dia));
}

async function exigirFechaLibre(tx: ClienteDeTransaccion, fecha: Date): Promise<void> {
  const otro = await tx.feriado.findUnique({
    where: { fecha },
    select: { nombre: true, activo: true },
  });
  if (otro) {
    throw new ErrorDeValidacion({
      fecha: [
        otro.activo
          ? `Ese día ya es feriado: «${otro.nombre}».`
          : `Ese día ya está en la lista, desactivado: «${otro.nombre}». Reactívelo.`,
      ],
    });
  }
}

/** «Agregar feriado» (RN-117, S-08): un día que no cuenta en los plazos de soporte. */
export async function agregarFeriado(
  entrada: FeriadoNuevo,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  const fecha = fechaDelDia(entrada.fecha);
  await exigirFechaLibre(ctx.tx, fecha);
  const feriado = await ctx.tx.feriado.create({
    data: { fecha, nombre: entrada.nombre },
    select: { id: true },
  });
  ctx.anotarEvento({
    descripcion: `Agregó el feriado del ${formatearFechaCalendario(fecha)}: ${entrada.nombre}`,
    entidadTipo: 'Feriado',
    entidadId: feriado.id,
    entidadFolio: formatearFechaCalendario(fecha),
    datosDespues: { fecha: formatearFechaCalendario(fecha), nombre: entrada.nombre, activo: true },
  });
  return feriado;
}

async function feriadoParaCambiar(ctx: ContextoDeServicio, id: string) {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  const feriado = await ctx.tx.feriado.findUnique({ where: { id } });
  if (!feriado) throw new ErrorNoEncontrado(`Feriado ${id} inexistente`);
  return feriado;
}

async function guardarFeriado(
  ctx: ContextoDeServicio,
  feriado: { id: string; version: number },
  version: number,
  cambios: { nombre?: string; activo?: boolean },
): Promise<void> {
  const { count } = await ctx.tx.feriado.updateMany({
    where: { id: feriado.id, version },
    data: { ...cambios, version: { increment: 1 }, actualizadoEn: new Date() },
  });
  if (count === 0) throw new ErrorDeConflicto(`Feriado ${feriado.id}, versión ${version}`);
}

/** «Editar» el nombre de un feriado. La fecha no cambia: se desactiva y se agrega otro día. */
export async function editarFeriado(
  entrada: EdicionDeFeriado,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  const feriado = await feriadoParaCambiar(ctx, entrada.id);
  if (entrada.nombre === feriado.nombre) return { id: feriado.id };
  await guardarFeriado(ctx, feriado, entrada.version, { nombre: entrada.nombre });
  const dia = formatearFechaCalendario(feriado.fecha);
  ctx.anotarEvento({
    descripcion: `Cambió el nombre del feriado del ${dia}: ${entrada.nombre}`,
    entidadTipo: 'Feriado',
    entidadId: feriado.id,
    entidadFolio: dia,
    datosAntes: { nombre: feriado.nombre },
    datosDespues: { nombre: entrada.nombre },
  });
  return { id: feriado.id };
}

/** «Desactivar» o «Reactivar» un feriado: desactivado, el día vuelve a contar en los plazos. */
export async function cambiarEstadoDeFeriado(
  entrada: EstadoDeFeriado,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  const feriado = await feriadoParaCambiar(ctx, entrada.id);
  if (feriado.activo === entrada.activo) return { id: feriado.id };
  await guardarFeriado(ctx, feriado, entrada.version, { activo: entrada.activo });
  const dia = formatearFechaCalendario(feriado.fecha);
  ctx.anotarEvento({
    descripcion: `${entrada.activo ? 'Reactivó' : 'Desactivó'} el feriado del ${dia}: ${feriado.nombre}`,
    entidadTipo: 'Feriado',
    entidadId: feriado.id,
    entidadFolio: dia,
    datosAntes: { activo: feriado.activo },
    datosDespues: { activo: entrada.activo },
  });
  return { id: feriado.id };
}

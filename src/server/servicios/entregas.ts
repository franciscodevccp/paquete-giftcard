import type { EstadoTarjeta, Prisma } from '@/generated/prisma/client';
import {
  cantidadDeTarjetas,
  fechaLimiteDeRendicion,
  type EntregaDeAsignacion,
  type RecepcionDeAsignacion,
} from '@/lib/asignaciones';
import { diaEnChileComoFecha } from '@/lib/fechas';
import { formatearFechaCalendario } from '@/lib/formato';
import { aFechaSinHora, aTextoDeDia } from '@/lib/tarjetas';
import { perteneceALaUnidadOSuperior } from '@/lib/traspasos';
import type { ClienteDeTransaccion, ContextoDeServicio } from '@/server/acciones/cliente';
import {
  ErrorDeConflicto,
  ErrorDeNegocio,
  ErrorDeValidacion,
  ErrorNoEncontrado,
} from '@/server/errores';
import { leerParametros } from '@/server/parametros';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { estaEnAlcance, exigirAlcance } from '@/server/permisos/verificar';

import { etiquetaDeLaAsignacion } from './asignaciones';
import { etiquetasDeEstados } from './estados-de-tarjeta';

/**
 * Entrega y recepción de una asignación (D.3; RN-30 a RN-32, S-04 y supuestos de T3.3 en
 * docs/05-reglas-de-negocio.md). «Registrar entrega» deja las tarjetas a cargo del responsable, con
 * el día de la entrega y la fecha límite de rendición, y «Confirmar recepción» la confirma quien las
 * recibió, como evidencia en la cadena de custodia. Todo va en la transacción de la acción: la
 * asignación, sus tarjetas, el movimiento de cada una y los eventos de la bitácora.
 */

const PERMISO_PARA_ENTREGAR: ClaveDePermiso = 'asignaciones.registrar_entrega';
const PERMISO_PARA_CONFIRMAR: ClaveDePermiso = 'asignaciones.confirmar_recepcion';

/** Estado de las tarjetas que se entregan: la entrega no lo cambia (RN-30). */
const ASIGNADA: EstadoTarjeta = 'ASIGNADA';

export type EntregaRegistrada = {
  id: string;
  folio: string;
  tarjetas: number;
  /** Fecha límite de rendición, «aaaa-mm-dd» (S-04). */
  fechaLimiteRendicion: string;
};
export type RecepcionConfirmada = { id: string; folio: string; tarjetas: number };

type UnidadLeida = { id: string; codigo: string; nombre: string; ruta: string };

const nombreDe = (unidad: { codigo: string; nombre: string }) =>
  `${unidad.codigo} · ${unidad.nombre}`;

/** La asignación con lo que revisan la entrega y la recepción, o «no encontrado». */
async function leerAsignacion(tx: ClienteDeTransaccion, id: string) {
  const asignacion = await tx.asignacion.findUnique({
    where: { id },
    select: {
      id: true,
      folio: true,
      estado: true,
      version: true,
      fechaAsignacion: true,
      responsableId: true,
      recibidoPorId: true,
      unidadDestino: { select: { id: true, codigo: true, nombre: true, ruta: true } },
    },
  });
  if (!asignacion) throw new ErrorNoEncontrado(`Asignación ${id} inexistente`);
  return asignacion;
}

/** El estado de la asignación no admite la acción: el mensaje nombra el estado que la admite. */
async function enOtroEstado(
  tx: ClienteDeTransaccion,
  actual: string,
  esperado: string,
  accion: string,
): Promise<ErrorDeNegocio> {
  const [etiquetaActual, etiquetaEsperada] = [
    await etiquetaDeLaAsignacion(tx, actual),
    await etiquetaDeLaAsignacion(tx, esperado),
  ];
  return new ErrorDeNegocio(
    `La asignación está «${etiquetaActual}»: ${accion} solo en una asignación «${etiquetaEsperada}».`,
  );
}

/** Las tarjetas vigentes de la asignación, por identificador. */
async function tarjetasVigentes(tx: ClienteDeTransaccion, asignacionId: string) {
  const vigentes = await tx.asignacionTarjeta.findMany({
    where: { asignacionId, activa: true },
    select: { tarjetaId: true },
  });
  const tarjetas = await tx.tarjeta.findMany({
    where: { id: { in: vigentes.map((fila) => fila.tarjetaId) } },
    select: {
      id: true,
      identificador: true,
      estado: true,
      version: true,
      montoInicial: true,
      subestadoId: true,
      unidadCustodiaId: true,
    },
    orderBy: { identificador: 'asc' },
  });
  if (tarjetas.length === 0) throw new ErrorDeNegocio('La asignación no tiene tarjetas vigentes.');
  return tarjetas;
}

/**
 * La fecha de entrega (D.3): no posterior a hoy ni anterior al día de la asignación, en Chile
 * (supuesto de T3.3). Los días «aaaa-mm-dd» se comparan como texto.
 */
function revisarFechaDeEntrega(fechaEntrega: string, fechaAsignacion: Date, ahora: Date): void {
  const hoy = aTextoDeDia(diaEnChileComoFecha(ahora));
  const diaDeLaAsignacion = diaEnChileComoFecha(fechaAsignacion);
  if (fechaEntrega > hoy) {
    throw new ErrorDeValidacion({
      fechaEntrega: ['La fecha de entrega no puede ser posterior a hoy.'],
    });
  }
  if (fechaEntrega < aTextoDeDia(diaDeLaAsignacion)) {
    throw new ErrorDeValidacion({
      fechaEntrega: [
        `La fecha de entrega no puede ser anterior a la de la asignación, el ${formatearFechaCalendario(diaDeLaAsignacion)}.`,
      ],
    });
  }
}

/**
 * Quién recibe es el responsable de la asignación (RN-30, RN-31), con la cuenta activa. Para que
 * reciba otra persona, se anula la asignación y se asigna de nuevo (supuesto de T3.3).
 */
async function quienRecibe(
  tx: ClienteDeTransaccion,
  responsableId: string,
): Promise<{ id: string; nombre: string }> {
  const responsable = await tx.user.findUniqueOrThrow({
    where: { id: responsableId },
    select: { id: true, name: true, estado: true },
  });
  if (responsable.estado !== 'ACTIVO') {
    throw new ErrorDeNegocio(
      `${responsable.name}, responsable de la asignación, no tiene la cuenta activa y no puede recibir las tarjetas. Anule la asignación y asígnelas a otra persona.`,
    );
  }
  return { id: responsable.id, nombre: responsable.name };
}

/**
 * Quién entrega (D.3): un usuario activo, distinto de quien recibe, con su unidad principal en el
 * alcance de `asignaciones.registrar_entrega`, que pertenece a la unidad que custodia las tarjetas o
 * a una superior (supuesto de T3.3). Uno fuera del alcance tiene el mismo error que uno que no existe.
 */
async function quienEntrega(
  ctx: ContextoDeServicio,
  id: string,
  receptor: { id: string },
  custodia: UnidadLeida,
): Promise<{ id: string; nombre: string }> {
  const usuario = await ctx.tx.user.findUnique({
    where: { id },
    select: { id: true, name: true, estado: true, unidadPrincipal: { select: { ruta: true } } },
  });
  if (
    !usuario ||
    !estaEnAlcance(ctx.usuario, PERMISO_PARA_ENTREGAR, usuario.unidadPrincipal.ruta)
  ) {
    throw new ErrorDeValidacion({ entregadoPorId: ['Elija de la lista a quién entrega.'] });
  }
  if (usuario.estado !== 'ACTIVO') {
    throw new ErrorDeValidacion({
      entregadoPorId: [`${usuario.name} no tiene la cuenta activa. Elija a otra persona.`],
    });
  }
  if (usuario.id === receptor.id) {
    throw new ErrorDeValidacion({
      entregadoPorId: ['Quien entrega debe ser una persona distinta de quien recibe.'],
    });
  }
  if (!perteneceALaUnidadOSuperior(usuario.unidadPrincipal.ruta, custodia.ruta)) {
    throw new ErrorDeValidacion({
      entregadoPorId: [
        `Quien entrega debe pertenecer a la unidad que custodia las tarjetas (${nombreDe(custodia)}) o a una unidad superior.`,
      ],
    });
  }
  return { id: usuario.id, nombre: usuario.name };
}

/**
 * «Registrar entrega» (D.3, RN-30): en una asignación Emitida, sus tarjetas quedan a cargo del
 * responsable, con el día de la entrega y la fecha límite de rendición (S-04), y la asignación pasa
 * a Entregada. Exige `asignaciones.registrar_entrega` sobre la unidad de destino, que custodia las
 * tarjetas; fuera de ella responde «no encontrado».
 */
export async function registrarEntrega(
  entrada: EntregaDeAsignacion,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<EntregaRegistrada> {
  const asignacion = await leerAsignacion(ctx.tx, entrada.asignacionId);
  const custodia: UnidadLeida = asignacion.unidadDestino;
  exigirAlcance(ctx.usuario, PERMISO_PARA_ENTREGAR, custodia.ruta);
  if (asignacion.version !== entrada.version) {
    throw new ErrorDeConflicto(`Asignación ${asignacion.id}, versión ${entrada.version}`);
  }
  if (asignacion.estado !== 'EMITIDA') {
    throw await enOtroEstado(ctx.tx, asignacion.estado, 'EMITIDA', 'la entrega se registra');
  }
  revisarFechaDeEntrega(entrada.fechaEntrega, asignacion.fechaAsignacion, ahora);
  const receptor = await quienRecibe(ctx.tx, asignacion.responsableId);
  const entrega = await quienEntrega(ctx, entrada.entregadoPorId, receptor, custodia);

  const tarjetas = await tarjetasVigentes(ctx.tx, asignacion.id);
  const etiquetas = await etiquetasDeEstados(ctx.tx);
  const etiqueta = (codigo: string) => etiquetas.get(codigo) ?? codigo;
  const noAsignada = tarjetas.find((tarjeta) => tarjeta.estado !== ASIGNADA);
  if (noAsignada) {
    throw new ErrorDeNegocio(
      noAsignada.estado === 'BLOQUEADA'
        ? `La tarjeta ${noAsignada.identificador} está «${etiqueta(noAsignada.estado)}»: desbloquéela antes de registrar la entrega.`
        : `La tarjeta ${noAsignada.identificador} está «${etiqueta(noAsignada.estado)}»: solo se entregan tarjetas «${etiqueta(ASIGNADA)}».`,
    );
  }

  // S-04: con el plazo vigente al registrar la entrega. Un cambio posterior no mueve la fecha.
  const parametros = await leerParametros(['rendicion.plazo_dias'], ctx.tx);
  const limite = fechaLimiteDeRendicion(entrada.fechaEntrega, parametros['rendicion.plazo_dias']);
  const fechaEntrega = aFechaSinHora(entrada.fechaEntrega);
  const fechaLimite = aFechaSinHora(limite);

  // Con la versión, el estado y la custodia leídos en la condición: si otra persona cambió una
  // tarjeta mientras tanto, la entrega completa se rechaza y no pisa su cambio.
  const { count } = await ctx.tx.tarjeta.updateMany({
    where: {
      OR: tarjetas.map(({ id, version }) => ({ id, version })),
      estado: ASIGNADA,
      unidadCustodiaId: custodia.id,
    },
    data: {
      responsableCustodiaId: receptor.id,
      fechaEntrega,
      fechaLimiteRendicion: fechaLimite,
      version: { increment: 1 },
    },
  });
  if (count !== tarjetas.length) {
    throw new ErrorDeConflicto(`Entrega: ${count} de ${tarjetas.length} tarjetas sin cambios`);
  }
  const entregada = await ctx.tx.asignacion.updateMany({
    where: { id: asignacion.id, version: asignacion.version, estado: 'EMITIDA' },
    data: {
      estado: 'ENTREGADA',
      fechaEntrega,
      entregadoPorId: entrega.id,
      recibidoPorId: receptor.id,
      fechaLimiteRendicion: fechaLimite,
      version: { increment: 1 },
    },
  });
  if (entregada.count === 0) {
    throw new ErrorDeConflicto(`Asignación ${asignacion.id}, versión ${asignacion.version}`);
  }

  // El eslabón de cada tarjeta en su historial y en la cadena de custodia (C.9, D.6): la unidad no
  // cambia, y la tarjeta pasa de quien entrega a quien recibe.
  await ctx.tx.movimientoTarjeta.createMany({
    data: tarjetas.map((tarjeta): Prisma.MovimientoTarjetaCreateManyInput => ({
      tarjetaId: tarjeta.id,
      tipo: 'ENTREGA',
      estadoAnterior: ASIGNADA,
      estadoNuevo: ASIGNADA,
      subestadoId: tarjeta.subestadoId,
      monto: tarjeta.montoInicial,
      unidadOrigenId: custodia.id,
      unidadDestinoId: custodia.id,
      responsableOrigenId: entrega.id,
      responsableDestinoId: receptor.id,
      referenciaTipo: 'Asignacion',
      referenciaId: asignacion.id,
      usuarioId: ctx.usuario.id,
      fecha: ahora,
    })),
  });

  const diaDeEntrega = formatearFechaCalendario(fechaEntrega);
  const plazo = formatearFechaCalendario(fechaLimite);
  const [estadoAntes, estadoDespues] = [
    await etiquetaDeLaAsignacion(ctx.tx, 'EMITIDA'),
    await etiquetaDeLaAsignacion(ctx.tx, 'ENTREGADA'),
  ];
  ctx.anotarEvento({
    descripcion: `Registró la entrega de la asignación ${asignacion.folio}: ${entrega.nombre} entregó ${cantidadDeTarjetas(tarjetas.length)} a ${receptor.nombre} el ${diaDeEntrega}`,
    entidadTipo: 'Asignacion',
    entidadId: asignacion.id,
    entidadFolio: asignacion.folio,
    datosAntes: { estado: estadoAntes },
    datosDespues: {
      estado: estadoDespues,
      fechaDeEntrega: diaDeEntrega,
      entregadoPor: entrega.nombre,
      recibidoPor: receptor.nombre,
      plazoDeRendicion: plazo,
    },
  });
  for (const tarjeta of tarjetas) {
    ctx.anotarEvento({
      descripcion: `Registró la entrega de la tarjeta ${tarjeta.identificador} a ${receptor.nombre}, con la asignación ${asignacion.folio}`,
      entidadTipo: 'Tarjeta',
      entidadId: tarjeta.id,
      entidadFolio: tarjeta.identificador,
      datosDespues: {
        aCargoDe: receptor.nombre,
        fechaDeEntrega: diaDeEntrega,
        plazoDeRendicion: plazo,
      },
    });
  }
  return {
    id: asignacion.id,
    folio: asignacion.folio,
    tarjetas: tarjetas.length,
    fechaLimiteRendicion: limite,
  };
}

/**
 * «Confirmar recepción» (D.3, RN-31): quien recibió las tarjetas confirma en la plataforma que las
 * recibió, y la asignación pasa de Entregada a Recibida. Exige `asignaciones.confirmar_recepcion`
 * sobre la unidad de destino; fuera de ella responde «no encontrado». Nadie la confirma por otra
 * persona. No cambia las tarjetas: cada una deja su movimiento «Recepción», como evidencia en la
 * cadena de custodia.
 */
export async function confirmarRecepcion(
  entrada: RecepcionDeAsignacion,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<RecepcionConfirmada> {
  const asignacion = await leerAsignacion(ctx.tx, entrada.asignacionId);
  exigirAlcance(ctx.usuario, PERMISO_PARA_CONFIRMAR, asignacion.unidadDestino.ruta);
  if (asignacion.version !== entrada.version) {
    throw new ErrorDeConflicto(`Asignación ${asignacion.id}, versión ${entrada.version}`);
  }
  if (asignacion.estado !== 'ENTREGADA' || !asignacion.recibidoPorId) {
    throw await enOtroEstado(ctx.tx, asignacion.estado, 'ENTREGADA', 'la recepción se confirma');
  }
  const receptor = await ctx.tx.user.findUniqueOrThrow({
    where: { id: asignacion.recibidoPorId },
    select: { id: true, name: true },
  });
  if (receptor.id !== ctx.usuario.id) {
    throw new ErrorDeNegocio(
      `Solo ${receptor.name}, que recibió las tarjetas, puede confirmar su recepción.`,
    );
  }
  const tarjetas = await tarjetasVigentes(ctx.tx, asignacion.id);

  const recibida = await ctx.tx.asignacion.updateMany({
    where: { id: asignacion.id, version: asignacion.version, estado: 'ENTREGADA' },
    data: { estado: 'RECIBIDA', recepcionConfirmadaEn: ahora, version: { increment: 1 } },
  });
  if (recibida.count === 0) {
    throw new ErrorDeConflicto(`Asignación ${asignacion.id}, versión ${asignacion.version}`);
  }

  // Evidencia en la cadena de custodia (RN-31): la tarjeta no cambia, ni su estado ni su versión.
  await ctx.tx.movimientoTarjeta.createMany({
    data: tarjetas.map((tarjeta): Prisma.MovimientoTarjetaCreateManyInput => ({
      tarjetaId: tarjeta.id,
      tipo: 'RECEPCION',
      estadoAnterior: tarjeta.estado,
      estadoNuevo: tarjeta.estado,
      subestadoId: tarjeta.subestadoId,
      unidadOrigenId: tarjeta.unidadCustodiaId,
      unidadDestinoId: tarjeta.unidadCustodiaId,
      responsableDestinoId: receptor.id,
      referenciaTipo: 'Asignacion',
      referenciaId: asignacion.id,
      usuarioId: ctx.usuario.id,
      fecha: ahora,
    })),
  });

  const [estadoAntes, estadoDespues] = [
    await etiquetaDeLaAsignacion(ctx.tx, 'ENTREGADA'),
    await etiquetaDeLaAsignacion(ctx.tx, 'RECIBIDA'),
  ];
  ctx.anotarEvento({
    descripcion: `Confirmó la recepción de la asignación ${asignacion.folio}: ${cantidadDeTarjetas(tarjetas.length)}`,
    entidadTipo: 'Asignacion',
    entidadId: asignacion.id,
    entidadFolio: asignacion.folio,
    datosAntes: { estado: estadoAntes },
    datosDespues: { estado: estadoDespues, recepcionConfirmada: ahora.toISOString() },
  });
  for (const tarjeta of tarjetas) {
    ctx.anotarEvento({
      descripcion: `Confirmó la recepción de la tarjeta ${tarjeta.identificador}, con la asignación ${asignacion.folio}`,
      entidadTipo: 'Tarjeta',
      entidadId: tarjeta.id,
      entidadFolio: tarjeta.identificador,
      datosDespues: { recepcionConfirmada: ahora.toISOString() },
    });
  }
  return { id: asignacion.id, folio: asignacion.folio, tarjetas: tarjetas.length };
}

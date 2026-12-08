import type { Prisma } from '@/generated/prisma/client';
import { perteneceALaUnidadOSuperior, type TraspasoNuevo } from '@/lib/traspasos';
import type { ContextoDeServicio } from '@/server/acciones/cliente';
import {
  ErrorDeConflicto,
  ErrorDeNegocio,
  ErrorDeValidacion,
  ErrorNoEncontrado,
} from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { estaEnAlcance, exigirAlcance } from '@/server/permisos/verificar';

import { etiquetasDeEstados } from './estados-de-tarjeta';

/**
 * Traspaso de custodia (D.6; RN-26 y supuestos de T3.1 en docs/05-reglas-de-negocio.md): mueve
 * tarjetas Disponibles de la unidad que las custodia a otra, con quién entrega y quién recibe. La
 * tarjeta sigue Disponible y conserva su subestado: cambia solo su custodia. Todo va en la
 * transacción de la acción: el traspaso con su folio, sus tarjetas, el movimiento de cada una y los
 * eventos de la bitácora.
 */

const PERMISO: ClaveDePermiso = 'asignaciones.traspasar';

/** Estado de las tarjetas que se traspasan: antes y después del traspaso (RN-26). */
const ESTADO_QUE_SE_TRASPASA = 'DISPONIBLE';

export type TraspasoRegistrado = { id: string; folio: string; tarjetas: number };

type UnidadLeida = { id: string; codigo: string; nombre: string; ruta: string };

const nombreDe = (unidad: { codigo: string; nombre: string }) =>
  `${unidad.codigo} · ${unidad.nombre}`;

/**
 * Las tarjetas del traspaso: existen, la unidad que las custodia está en el alcance, es la misma
 * para todas y están Disponibles. Una tarjeta fuera del alcance responde «no encontrado», como si no
 * existiera (docs/08-seguridad.md, sección 3).
 */
async function tarjetasDelTraspaso(ctx: ContextoDeServicio, ids: readonly string[]) {
  // Una sola relación por consulta: dentro de la transacción se leen de a una (docs/07, trampas).
  const tarjetas = await ctx.tx.tarjeta.findMany({
    where: { id: { in: [...ids] } },
    select: {
      id: true,
      identificador: true,
      estado: true,
      unidadCustodia: { select: { id: true, codigo: true, nombre: true, ruta: true } },
    },
    orderBy: { identificador: 'asc' },
  });
  const [primera] = tarjetas;
  if (!primera || tarjetas.length !== ids.length) {
    throw new ErrorNoEncontrado(`Traspaso: ${ids.length - tarjetas.length} tarjetas inexistentes`);
  }
  for (const tarjeta of tarjetas) exigirAlcance(ctx.usuario, PERMISO, tarjeta.unidadCustodia.ruta);

  const origen: UnidadLeida = primera.unidadCustodia;
  const deOtraUnidad = tarjetas.find((tarjeta) => tarjeta.unidadCustodia.id !== origen.id);
  if (deOtraUnidad) {
    throw new ErrorDeValidacion({
      tarjetaIds: [
        `Las tarjetas de un traspaso deben estar en la misma unidad de origen: ${deOtraUnidad.identificador} está en ${nombreDe(deOtraUnidad.unidadCustodia)}.`,
      ],
    });
  }

  const noDisponible = tarjetas.find((tarjeta) => tarjeta.estado !== ESTADO_QUE_SE_TRASPASA);
  if (noDisponible) {
    const etiquetas = await etiquetasDeEstados(ctx.tx);
    const etiqueta = (codigo: string) => etiquetas.get(codigo) ?? codigo;
    throw new ErrorDeNegocio(
      `La tarjeta ${noDisponible.identificador} está «${etiqueta(noDisponible.estado)}»: solo se traspasan tarjetas «${etiqueta(ESTADO_QUE_SE_TRASPASA)}».`,
    );
  }
  return { tarjetas, origen };
}

/** La unidad de destino: en el alcance, activa y distinta de la de origen. */
async function unidadDeDestino(
  ctx: ContextoDeServicio,
  id: string,
  origen: UnidadLeida,
): Promise<UnidadLeida> {
  const destino = await ctx.tx.unidadOrganizacional.findUnique({
    where: { id },
    select: { id: true, codigo: true, nombre: true, ruta: true, activa: true },
  });
  if (!destino) throw new ErrorNoEncontrado(`Unidad ${id} inexistente`);
  exigirAlcance(ctx.usuario, PERMISO, destino.ruta);
  if (destino.id === origen.id) {
    throw new ErrorDeValidacion({
      unidadDestinoId: ['La unidad de destino debe ser distinta de la unidad de origen.'],
    });
  }
  if (!destino.activa) {
    throw new ErrorDeValidacion({
      unidadDestinoId: ['La unidad de destino está desactivada. Elija una unidad activa.'],
    });
  }
  return destino;
}

/**
 * Quién entrega o quién recibe: un usuario activo, con su unidad principal en el alcance de quien
 * registra, que pertenece a la unidad indicada o a una superior (supuestos de T3.1). Uno fuera del
 * alcance tiene el mismo error que uno que no existe.
 */
async function persona(
  ctx: ContextoDeServicio,
  id: string,
  unidad: UnidadLeida,
  campo: 'entregadoPorId' | 'recibidoPorId',
): Promise<{ id: string; nombre: string }> {
  const usuario = await ctx.tx.user.findUnique({
    where: { id },
    select: { id: true, name: true, estado: true, unidadPrincipal: { select: { ruta: true } } },
  });
  const quien = campo === 'entregadoPorId' ? 'quién entrega' : 'quién recibe';
  if (!usuario || !estaEnAlcance(ctx.usuario, PERMISO, usuario.unidadPrincipal.ruta)) {
    throw new ErrorDeValidacion({ [campo]: [`Elija ${quien} de la lista.`] });
  }
  if (usuario.estado !== 'ACTIVO') {
    throw new ErrorDeValidacion({
      [campo]: [`${usuario.name} no tiene la cuenta activa. Elija a otra persona.`],
    });
  }
  if (!perteneceALaUnidadOSuperior(usuario.unidadPrincipal.ruta, unidad.ruta)) {
    throw new ErrorDeValidacion({
      [campo]: [
        campo === 'entregadoPorId'
          ? `Quien entrega debe pertenecer a la unidad de origen (${nombreDe(unidad)}) o a una unidad superior.`
          : `Quien recibe debe pertenecer a la unidad de destino (${nombreDe(unidad)}) o a una unidad superior.`,
      ],
    });
  }
  return { id: usuario.id, nombre: usuario.name };
}

/** «Registrar traspaso» (D.6, RN-26). */
export async function registrarTraspaso(
  entrada: TraspasoNuevo,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<TraspasoRegistrado> {
  const { tarjetas, origen } = await tarjetasDelTraspaso(ctx, entrada.tarjetaIds);
  const destino = await unidadDeDestino(ctx, entrada.unidadDestinoId, origen);
  const entrega = await persona(ctx, entrada.entregadoPorId, origen, 'entregadoPorId');
  const recibe = await persona(ctx, entrada.recibidoPorId, destino, 'recibidoPorId');
  const observacion = entrada.observacion === '' ? null : entrada.observacion;

  // Con el estado y la custodia leídos en la condición: si otra persona cambió una tarjeta mientras
  // tanto, el traspaso completo se rechaza y no pisa su cambio.
  const { count } = await ctx.tx.tarjeta.updateMany({
    where: {
      id: { in: tarjetas.map((tarjeta) => tarjeta.id) },
      estado: ESTADO_QUE_SE_TRASPASA,
      unidadCustodiaId: origen.id,
    },
    data: { unidadCustodiaId: destino.id, version: { increment: 1 } },
  });
  if (count !== tarjetas.length) {
    throw new ErrorDeConflicto(`Traspaso: ${count} de ${tarjetas.length} tarjetas sin cambios`);
  }
  // Las filas ya están tomadas: el movimiento guarda el monto y el subestado vigentes, aunque otra
  // persona los haya cambiado después de la primera lectura.
  const vigentes = await ctx.tx.tarjeta.findMany({
    where: { id: { in: tarjetas.map((tarjeta) => tarjeta.id) } },
    select: { id: true, identificador: true, subestadoId: true, montoInicial: true },
    orderBy: { identificador: 'asc' },
  });

  // El folio lo pone la base (TRA-AAAA-NNNNNN, docs/04).
  const traspaso = await ctx.tx.traspaso.create({
    data: {
      unidadOrigenId: origen.id,
      unidadDestinoId: destino.id,
      entregadoPorId: entrega.id,
      recibidoPorId: recibe.id,
      fecha: ahora,
      observacion,
      creadoPorId: ctx.usuario.id,
    },
    select: { id: true, folio: true },
  });
  await ctx.tx.traspasoTarjeta.createMany({
    data: vigentes.map((tarjeta) => ({ traspasoId: traspaso.id, tarjetaId: tarjeta.id })),
  });

  // El eslabón de la cadena de custodia de cada tarjeta (C.9, D.6).
  await ctx.tx.movimientoTarjeta.createMany({
    data: vigentes.map((tarjeta): Prisma.MovimientoTarjetaCreateManyInput => ({
      tarjetaId: tarjeta.id,
      tipo: 'TRASPASO_CUSTODIA',
      estadoAnterior: ESTADO_QUE_SE_TRASPASA,
      estadoNuevo: ESTADO_QUE_SE_TRASPASA,
      subestadoId: tarjeta.subestadoId,
      // El monto asignado al momento del traspaso: lo muestra el comprobante.
      monto: tarjeta.montoInicial,
      unidadOrigenId: origen.id,
      unidadDestinoId: destino.id,
      responsableOrigenId: entrega.id,
      responsableDestinoId: recibe.id,
      detalle: observacion,
      referenciaTipo: 'Traspaso',
      referenciaId: traspaso.id,
      usuarioId: ctx.usuario.id,
      fecha: ahora,
    })),
  });

  ctx.anotarEvento({
    descripcion: `Registró el traspaso de custodia ${traspaso.folio}: ${vigentes.length === 1 ? '1 tarjeta' : `${vigentes.length} tarjetas`} de ${origen.codigo} a ${destino.codigo}`,
    entidadTipo: 'Traspaso',
    entidadId: traspaso.id,
    entidadFolio: traspaso.folio,
    datosDespues: {
      folio: traspaso.folio,
      unidadDeOrigen: nombreDe(origen),
      unidadDeDestino: nombreDe(destino),
      entrega: entrega.nombre,
      recibe: recibe.nombre,
      tarjetas: vigentes.map((tarjeta) => tarjeta.identificador),
      ...(observacion ? { observacion } : {}),
    },
  });
  for (const tarjeta of vigentes) {
    ctx.anotarEvento({
      descripcion: `Traspasó la custodia de la tarjeta ${tarjeta.identificador} con el traspaso ${traspaso.folio}`,
      entidadTipo: 'Tarjeta',
      entidadId: tarjeta.id,
      entidadFolio: tarjeta.identificador,
      datosAntes: { unidadCustodia: nombreDe(origen) },
      datosDespues: { unidadCustodia: nombreDe(destino), traspaso: traspaso.folio },
    });
  }
  return { id: traspaso.id, folio: traspaso.folio, tarjetas: vigentes.length };
}

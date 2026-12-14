import type { EstadoTicket, Prisma, TipoEventoTicket } from '@/generated/prisma/client';
import { formatearFechaHora } from '@/lib/formato';
import {
  ACCIONES_DE_SOPORTE,
  ESTADOS_QUE_ADMITEN,
  NOMBRES_DE_ACCIONES,
  admite,
  admiteAdjuntos,
  nombreDelNivel,
  rutasQueContienen,
  type AccionDeTicket,
  type AsignacionDeTicket,
  type CierreDeTicket,
  type ComentarioDeTicket,
  type ReaperturaDeTicket,
  type ReclasificacionDeTicket,
  type ResolucionDeTicket,
  type RespuestaDeTicket,
  type TicketNuevo,
} from '@/lib/tickets';
import type { ClienteDeTransaccion, ContextoDeServicio } from '@/server/acciones/cliente';
import { etiquetaInicial } from '@/server/configuracion/estados';
import {
  ErrorDeConflicto,
  ErrorDeNegocio,
  ErrorDeValidacion,
  ErrorNoEncontrado,
} from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { vigentesEn, type ContextoDeUsuario } from '@/server/permisos/contexto';
import { estaEnAlcance, exigirAlcance } from '@/server/permisos/verificar';
import { vencimientosDelTicket } from '@/server/servicios/niveles-de-servicio';

import { exigirValorDeCatalogo } from './catalogos';

/**
 * Plataforma de tickets (K.3 a K.7 y K.9; RN-115 a RN-121 y supuestos de T10.1 en
 * docs/05-reglas-de-negocio.md, sección 9). Quien registra un ticket lo sigue, lo comenta y lo
 * reabre; soporte, con `soporte.gestionar` sobre la unidad del ticket, lo asigna, lo responde, lo
 * reclasifica, lo resuelve y lo cierra. Cada acción compara y aumenta la versión del ticket, deja un
 * evento en su historial de atención y otro en la bitácora, en la transacción de la acción. El
 * correo a quien lo registró y a su responsable sale después de confirmarla (K.2).
 */

const PERMISO_PARA_VER_TODOS: ClaveDePermiso = 'soporte.ver_todos';
const PERMISO_PARA_GESTIONAR: ClaveDePermiso = 'soporte.gestionar';

/** El ticket que cambió y el cambio, para el correo de cada cambio (K.2). */
export type CambioDeTicket = { id: string; folio: string; cambio: string };

/** Opciones internas del registro, que no llegan desde la pantalla. */
export type OpcionesDelRegistro = {
  /** Folio fijo de un caso preparado de la DEMO, como `TKT-DEMO-0001` (C-15, docs/09). */
  folio?: string;
};

/** Etiqueta vigente de un estado del ticket: el administrador la cambia (L.4). */
export async function etiquetaDelEstadoDeTicket(
  cliente: Pick<ClienteDeTransaccion, 'estadoConfig'>,
  codigo: string,
): Promise<string> {
  const guardado = await cliente.estadoConfig.findFirst({
    where: { entidad: 'TICKET', codigo },
    select: { etiqueta: true },
  });
  return guardado?.etiqueta ?? etiquetaInicial('TICKET', codigo);
}

/**
 * Quién ve un ticket (docs/03, alcance de «Ticket»): quien lo registró, y soporte con
 * `soporte.ver_todos` o `soporte.gestionar` sobre la unidad del ticket. Para los demás no existe.
 */
export function puedeVerElTicket(
  usuario: ContextoDeUsuario,
  ticket: { creadoPorId: string; unidad: { ruta: string } },
): boolean {
  return (
    ticket.creadoPorId === usuario.id ||
    estaEnAlcance(usuario, PERMISO_PARA_VER_TODOS, ticket.unidad.ruta) ||
    estaEnAlcance(usuario, PERMISO_PARA_GESTIONAR, ticket.unidad.ruta)
  );
}

/**
 * Quién puede ser responsable de un ticket de la unidad (K.6; supuesto de T10.1): un usuario activo
 * con un rol vigente que da `soporte.gestionar` sobre esa unidad o sobre una superior.
 */
export function condicionDeResponsables(rutaDelTicket: string, ahora: Date): Prisma.UserWhereInput {
  return {
    estado: 'ACTIVO',
    roles: {
      some: {
        AND: [
          vigentesEn(ahora),
          { unidad: { ruta: { in: rutasQueContienen(rutaDelTicket) } } },
          {
            rol: {
              activo: true,
              permisos: { some: { permiso: { clave: PERMISO_PARA_GESTIONAR } } },
            },
          },
        ],
      },
    },
  };
}

/** «Registrar incidencia» (K.4, K.9; RN-115): queda Abierto, en la unidad de quien lo registra. */
export async function registrarTicket(
  entrada: TicketNuevo,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
  opciones: OpcionesDelRegistro = {},
): Promise<CambioDeTicket> {
  const quien = await ctx.tx.user.findUniqueOrThrow({
    where: { id: ctx.usuario.id },
    select: { unidadPrincipalId: true },
  });
  const categoria = await exigirValorDeCatalogo(ctx.tx, {
    clave: 'CATEGORIA_TICKET',
    id: entrada.categoriaId,
    campo: 'categoriaId',
  });
  // Los vencimientos se calculan con la tabla de niveles, el horario y los feriados vigentes (RN-116).
  const vencimientos = await vencimientosDelTicket(ctx.tx, entrada.nivel, ahora);
  const ticket = await ctx.tx.ticket.create({
    data: {
      ...(opciones.folio ? { folio: opciones.folio } : {}),
      titulo: entrada.titulo,
      descripcion: entrada.descripcion,
      nivel: entrada.nivel,
      categoriaId: categoria.id,
      creadoPorId: ctx.usuario.id,
      unidadId: quien.unidadPrincipalId,
      creadoEn: ahora,
      ...vencimientos,
    },
    select: { id: true, folio: true },
  });
  await ctx.tx.ticketEvento.create({
    data: { ticketId: ticket.id, tipo: 'CREACION', autorId: ctx.usuario.id, fecha: ahora },
  });

  ctx.anotarEvento({
    descripcion: `Registró el ticket ${ticket.folio}: ${entrada.titulo}`,
    entidadTipo: 'Ticket',
    entidadId: ticket.id,
    entidadFolio: ticket.folio,
    datosDespues: {
      titulo: entrada.titulo,
      nivel: nombreDelNivel(entrada.nivel),
      categoria: categoria.nombre,
      estado: await etiquetaDelEstadoDeTicket(ctx.tx, 'ABIERTO'),
      ...textosDeLosVencimientos(vencimientos),
    },
  });
  return { id: ticket.id, folio: ticket.folio, cambio: 'Se registró el ticket.' };
}

type TicketLeido = {
  id: string;
  folio: string;
  estado: EstadoTicket;
  nivel: string;
  version: number;
  creadoPorId: string;
  responsableId: string | null;
  creadoEn: Date;
  primeraRespuestaEn: Date | null;
  respuestaVenceEn: Date | null;
  solucionVenceEn: Date | null;
  unidad: { ruta: string };
};

/** Los vencimientos, como los guarda la bitácora: «dd-mm-aaaa hh:mm». */
function textosDeLosVencimientos(vencimientos: {
  respuestaVenceEn: Date | null;
  solucionVenceEn: Date | null;
}): { venceRespuesta: string | null; venceSolucion: string | null } {
  return {
    venceRespuesta: vencimientos.respuestaVenceEn
      ? formatearFechaHora(vencimientos.respuestaVenceEn)
      : null,
    venceSolucion: vencimientos.solucionVenceEn
      ? formatearFechaHora(vencimientos.solucionVenceEn)
      : null,
  };
}

/** Los vencimientos de la bitácora de una reclasificación: el de respuesta, si se recalculó. */
function vencimientosQueCambian(
  vencimientos: { respuestaVenceEn: Date | null; solucionVenceEn: Date | null },
  conLaRespuesta: boolean,
): { venceRespuesta?: string | null; venceSolucion: string | null } {
  const textos = textosDeLosVencimientos(vencimientos);
  return conLaRespuesta ? textos : { venceSolucion: textos.venceSolucion };
}

/**
 * Si se cumplió un plazo (RN-119): la respuesta o la solución llegaron a más tardar a su
 * vencimiento. Null si el ticket no tiene vencimientos, porque se registró antes de T10.2.
 */
function cumplio(vence: Date | null, cuando: Date): boolean | null {
  return vence === null ? null : cuando.getTime() <= vence.getTime();
}

/**
 * El ticket para una acción, o «no encontrado» si no existe o el usuario no lo ve. Una acción de
 * soporte exige además `soporte.gestionar` sobre su unidad, y una de quien lo registró, serlo.
 * Revisa que el estado admita la acción y, si la acción depende de lo que se vio en la pantalla, que
 * nadie haya cambiado el ticket desde entonces.
 */
async function ticketParaLaAccion(
  ctx: ContextoDeServicio,
  entrada: { ticketId: string; version?: number },
  accion: AccionDeTicket,
): Promise<TicketLeido> {
  // Una sola relación por consulta dentro de la transacción (docs/07, trampas de Prisma 7).
  const ticket = await ctx.tx.ticket.findUnique({
    where: { id: entrada.ticketId },
    select: {
      id: true,
      folio: true,
      estado: true,
      nivel: true,
      version: true,
      creadoPorId: true,
      responsableId: true,
      creadoEn: true,
      primeraRespuestaEn: true,
      respuestaVenceEn: true,
      solucionVenceEn: true,
      unidad: { select: { ruta: true } },
    },
  });
  if (!ticket || !puedeVerElTicket(ctx.usuario, ticket)) {
    throw new ErrorNoEncontrado(`Ticket ${entrada.ticketId} inexistente o fuera del alcance`);
  }
  if (ACCIONES_DE_SOPORTE.includes(accion)) {
    exigirAlcance(ctx.usuario, PERMISO_PARA_GESTIONAR, ticket.unidad.ruta);
  } else if (ticket.creadoPorId !== ctx.usuario.id) {
    throw new ErrorDeNegocio(
      accion === 'COMENTAR'
        ? 'Solo quien registró el ticket agrega comentarios. Soporte usa «Responder».'
        : `Solo quien registró el ticket puede usar «${NOMBRES_DE_ACCIONES[accion]}».`,
    );
  }
  if (entrada.version !== undefined && ticket.version !== entrada.version) {
    throw new ErrorDeConflicto(`Ticket ${ticket.id}, versión ${entrada.version}`);
  }
  if (!admite(accion, ticket.estado)) {
    const actual = await etiquetaDelEstadoDeTicket(ctx.tx, ticket.estado);
    const admitidos: string[] = [];
    for (const estado of ESTADOS_QUE_ADMITEN[accion]) {
      admitidos.push(`«${await etiquetaDelEstadoDeTicket(ctx.tx, estado)}»`);
    }
    throw new ErrorDeNegocio(
      `El ticket está «${actual}»: «${NOMBRES_DE_ACCIONES[accion]}» corresponde solo a un ticket ${enumerar(admitidos)}.`,
    );
  }
  return ticket;
}

/** «a», «a o b», «a, b o c». */
function enumerar(elementos: string[]): string {
  if (elementos.length <= 1) return elementos.join('');
  return `${elementos.slice(0, -1).join(', ')} o ${elementos.at(-1)}`;
}

/**
 * Guarda el cambio si nadie más cambió el ticket desde que se leyó en la transacción, y aumenta su
 * versión.
 */
async function guardar(
  tx: ClienteDeTransaccion,
  ticket: Pick<TicketLeido, 'id' | 'version'>,
  datos: Prisma.TicketUncheckedUpdateManyInput,
): Promise<void> {
  const { count } = await tx.ticket.updateMany({
    where: { id: ticket.id, version: ticket.version },
    data: { ...datos, version: { increment: 1 } },
  });
  if (count === 0) throw new ErrorDeConflicto(`Ticket ${ticket.id}, versión ${ticket.version}`);
}

type EventoDelHistorial = {
  tipo: TipoEventoTicket;
  contenido?: string;
  /** El estado nuevo, si la acción lo cambió. */
  estadoNuevo?: EstadoTicket | null;
  valorAnterior?: string | null;
  valorNuevo?: string | null;
};

/** Deja la acción en el historial de atención del ticket (K.7): un evento por acción. */
async function anotarEnElHistorial(
  ctx: ContextoDeServicio,
  ticket: TicketLeido,
  evento: EventoDelHistorial,
  ahora: Date,
): Promise<void> {
  const cambiaDeEstado = evento.estadoNuevo != null && evento.estadoNuevo !== ticket.estado;
  await ctx.tx.ticketEvento.create({
    data: {
      ticketId: ticket.id,
      tipo: evento.tipo,
      autorId: ctx.usuario.id,
      contenido: evento.contenido ?? null,
      estadoAnterior: cambiaDeEstado ? ticket.estado : null,
      estadoNuevo: cambiaDeEstado ? evento.estadoNuevo : null,
      valorAnterior: evento.valorAnterior ?? null,
      valorNuevo: evento.valorNuevo ?? null,
      fecha: ahora,
    },
  });
}

/** Los datos del evento de la bitácora cuando la acción cambia el estado del ticket. */
async function cambioDeEstado(
  tx: ClienteDeTransaccion,
  antes: EstadoTicket,
  despues: EstadoTicket,
): Promise<{ antes: Record<string, string>; despues: Record<string, string> }> {
  if (antes === despues) return { antes: {}, despues: {} };
  return {
    antes: { estado: await etiquetaDelEstadoDeTicket(tx, antes) },
    despues: { estado: await etiquetaDelEstadoDeTicket(tx, despues) },
  };
}

/** Nombre de un usuario, leído en la transacción. */
async function nombreDelUsuario(tx: ClienteDeTransaccion, id: string): Promise<string> {
  const usuario = await tx.user.findUniqueOrThrow({ where: { id }, select: { name: true } });
  return usuario.name;
}

/**
 * «Agregar comentario», de quien registró el ticket (K.5). Si soporte esperaba su respuesta, el
 * ticket vuelve a «En atención» (RN-120).
 */
export async function comentarTicket(
  entrada: ComentarioDeTicket,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<CambioDeTicket> {
  const ticket = await ticketParaLaAccion(ctx, entrada, 'COMENTAR');
  const estadoNuevo: EstadoTicket =
    ticket.estado === 'EN_ESPERA_USUARIO' ? 'EN_ATENCION' : ticket.estado;
  await guardar(ctx.tx, ticket, { estado: estadoNuevo });
  await anotarEnElHistorial(
    ctx,
    ticket,
    { tipo: 'COMENTARIO', contenido: entrada.contenido, estadoNuevo },
    ahora,
  );

  const estado = await cambioDeEstado(ctx.tx, ticket.estado, estadoNuevo);
  ctx.anotarEvento({
    descripcion: `Agregó un comentario al ticket ${ticket.folio}`,
    entidadTipo: 'Ticket',
    entidadId: ticket.id,
    entidadFolio: ticket.folio,
    datosAntes: estado.antes,
    datosDespues: estado.despues,
  });
  return {
    id: ticket.id,
    folio: ticket.folio,
    cambio: 'Quien registró el ticket agregó un comentario.',
  };
}

/**
 * La primera respuesta de soporte (RN-119): fija `primeraRespuestaEn` y si se cumplió el plazo de
 * respuesta. Las respuestas siguientes no cambian nada.
 */
function primeraRespuesta(
  ticket: TicketLeido,
  ahora: Date,
): Pick<Prisma.TicketUncheckedUpdateManyInput, 'primeraRespuestaEn' | 'cumplioRespuesta'> {
  if (ticket.primeraRespuestaEn) return {};
  return { primeraRespuestaEn: ahora, cumplioRespuesta: cumplio(ticket.respuestaVenceEn, ahora) };
}

/**
 * «Responder», de soporte (K.5; RN-119, RN-120): la respuesta y el estado en que queda el ticket.
 * La primera respuesta fija `primeraRespuestaEn` y el cumplimiento del plazo de respuesta. Si el
 * ticket no tenía responsable, quien responde queda a cargo.
 */
export async function responderTicket(
  entrada: RespuestaDeTicket,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<CambioDeTicket> {
  const ticket = await ticketParaLaAccion(ctx, entrada, 'RESPONDER');
  const toma = ticket.responsableId === null;
  await guardar(ctx.tx, ticket, {
    estado: entrada.estado,
    ...primeraRespuesta(ticket, ahora),
    ...(toma ? { responsableId: ctx.usuario.id } : {}),
  });
  await anotarEnElHistorial(
    ctx,
    ticket,
    {
      tipo: 'RESPUESTA',
      contenido: entrada.contenido,
      estadoNuevo: entrada.estado,
      valorNuevo: toma ? ctx.usuario.nombre : null,
    },
    ahora,
  );

  const estado = await cambioDeEstado(ctx.tx, ticket.estado, entrada.estado);
  ctx.anotarEvento({
    descripcion: `Respondió el ticket ${ticket.folio}`,
    entidadTipo: 'Ticket',
    entidadId: ticket.id,
    entidadFolio: ticket.folio,
    datosAntes: { ...estado.antes, ...(toma ? { responsable: null } : {}) },
    datosDespues: { ...estado.despues, ...(toma ? { responsable: ctx.usuario.nombre } : {}) },
  });
  return { id: ticket.id, folio: ticket.folio, cambio: 'Soporte respondió el ticket.' };
}

/**
 * «Asignar responsable», de soporte (K.6): una persona activa con `soporte.gestionar` sobre la
 * unidad del ticket. Un ticket Abierto pasa a «En atención».
 */
export async function asignarTicket(
  entrada: AsignacionDeTicket,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<CambioDeTicket> {
  const ticket = await ticketParaLaAccion(ctx, entrada, 'ASIGNAR');
  if (ticket.responsableId === entrada.responsableId) {
    throw new ErrorDeValidacion({
      responsableId: ['Esa persona ya es la responsable del ticket. Elija a otra.'],
    });
  }
  const responsable = await ctx.tx.user.findFirst({
    where: {
      AND: [{ id: entrada.responsableId }, condicionDeResponsables(ticket.unidad.ruta, ahora)],
    },
    select: { id: true, name: true },
  });
  if (!responsable) {
    throw new ErrorDeValidacion({ responsableId: ['Elija al responsable de la lista.'] });
  }
  const anterior = ticket.responsableId
    ? await nombreDelUsuario(ctx.tx, ticket.responsableId)
    : null;
  const estadoNuevo: EstadoTicket = ticket.estado === 'ABIERTO' ? 'EN_ATENCION' : ticket.estado;
  await guardar(ctx.tx, ticket, { responsableId: responsable.id, estado: estadoNuevo });
  await anotarEnElHistorial(
    ctx,
    ticket,
    { tipo: 'ASIGNACION', estadoNuevo, valorAnterior: anterior, valorNuevo: responsable.name },
    ahora,
  );

  const estado = await cambioDeEstado(ctx.tx, ticket.estado, estadoNuevo);
  ctx.anotarEvento({
    descripcion: `Asignó el ticket ${ticket.folio} a ${responsable.name}`,
    entidadTipo: 'Ticket',
    entidadId: ticket.id,
    entidadFolio: ticket.folio,
    datosAntes: { ...estado.antes, responsable: anterior },
    datosDespues: { ...estado.despues, responsable: responsable.name },
  });
  return {
    id: ticket.id,
    folio: ticket.folio,
    cambio: `${responsable.name} quedó como responsable del ticket.`,
  };
}

/**
 * «Reclasificar», de soporte (K.9; RN-115): otro nivel, con motivo. No cambia el estado. Los plazos
 * que siguen pendientes se recalculan con el nivel nuevo, desde el registro del ticket: el de
 * solución siempre, porque el ticket no está resuelto, y el de respuesta mientras soporte no
 * responde. Un plazo ya cumplido conserva su vencimiento y su indicador (supuesto de T10.2).
 */
export async function reclasificarTicket(
  entrada: ReclasificacionDeTicket,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<CambioDeTicket> {
  const ticket = await ticketParaLaAccion(ctx, entrada, 'RECLASIFICAR');
  if (ticket.nivel === entrada.nivel) {
    throw new ErrorDeValidacion({
      nivel: [`El ticket ya es de nivel ${nombreDelNivel(entrada.nivel)}. Elija otro nivel.`],
    });
  }
  const nuevos = await vencimientosDelTicket(ctx.tx, entrada.nivel, ticket.creadoEn);
  // Un ticket registrado antes de T10.2 recibe sus dos vencimientos, con lo que ya ocurrió.
  const respuestaPendiente = !ticket.primeraRespuestaEn || !ticket.respuestaVenceEn;
  const vencimientos = {
    solucionVenceEn: nuevos.solucionVenceEn,
    solucionPlazoCantidad: nuevos.solucionPlazoCantidad,
    solucionPlazoUnidad: nuevos.solucionPlazoUnidad,
    ...(respuestaPendiente
      ? {
          respuestaVenceEn: nuevos.respuestaVenceEn,
          respuestaPlazoCantidad: nuevos.respuestaPlazoCantidad,
          respuestaPlazoUnidad: nuevos.respuestaPlazoUnidad,
          cumplioRespuesta: ticket.primeraRespuestaEn
            ? cumplio(nuevos.respuestaVenceEn, ticket.primeraRespuestaEn)
            : null,
        }
      : {}),
  };
  await guardar(ctx.tx, ticket, { nivel: entrada.nivel, ...vencimientos });
  await anotarEnElHistorial(
    ctx,
    ticket,
    {
      tipo: 'CAMBIO_NIVEL',
      contenido: entrada.motivo,
      valorAnterior: ticket.nivel,
      valorNuevo: entrada.nivel,
    },
    ahora,
  );

  const [antes, despues] = [nombreDelNivel(ticket.nivel), nombreDelNivel(entrada.nivel)];
  ctx.anotarEvento({
    descripcion: `Reclasificó el ticket ${ticket.folio} de nivel ${antes} a ${despues}`,
    entidadTipo: 'Ticket',
    entidadId: ticket.id,
    entidadFolio: ticket.folio,
    // Los vencimientos que cambiaron: el de respuesta solo si estaba pendiente.
    datosAntes: { nivel: antes, ...vencimientosQueCambian(ticket, respuestaPendiente) },
    datosDespues: {
      nivel: despues,
      motivo: entrada.motivo,
      ...vencimientosQueCambian(nuevos, respuestaPendiente),
    },
  });
  return {
    id: ticket.id,
    folio: ticket.folio,
    cambio: `Soporte reclasificó el ticket de nivel ${antes} a ${despues}.`,
  };
}

/**
 * «Resolver», de soporte (K.7; RN-119): la solución queda en el historial y fija `resueltoEn` y el
 * cumplimiento del plazo de solución. Si nadie había respondido, la solución es también la primera
 * respuesta, y si el ticket no tenía responsable, quien lo resuelve queda a cargo.
 */
export async function resolverTicket(
  entrada: ResolucionDeTicket,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<CambioDeTicket> {
  const ticket = await ticketParaLaAccion(ctx, entrada, 'RESOLVER');
  const toma = ticket.responsableId === null;
  await guardar(ctx.tx, ticket, {
    estado: 'RESUELTO',
    resueltoEn: ahora,
    cumplioSolucion: cumplio(ticket.solucionVenceEn, ahora),
    ...primeraRespuesta(ticket, ahora),
    ...(toma ? { responsableId: ctx.usuario.id } : {}),
  });
  await anotarEnElHistorial(
    ctx,
    ticket,
    {
      tipo: 'RESOLUCION',
      contenido: entrada.solucion,
      estadoNuevo: 'RESUELTO',
      valorNuevo: toma ? ctx.usuario.nombre : null,
    },
    ahora,
  );

  const estado = await cambioDeEstado(ctx.tx, ticket.estado, 'RESUELTO');
  ctx.anotarEvento({
    descripcion: `Resolvió el ticket ${ticket.folio}`,
    entidadTipo: 'Ticket',
    entidadId: ticket.id,
    entidadFolio: ticket.folio,
    datosAntes: { ...estado.antes, ...(toma ? { responsable: null } : {}) },
    datosDespues: { ...estado.despues, ...(toma ? { responsable: ctx.usuario.nombre } : {}) },
  });
  return { id: ticket.id, folio: ticket.folio, cambio: 'Soporte resolvió el ticket.' };
}

/** «Cerrar», de soporte (K.7): un ticket resuelto. Cerrado, ya no cambia. */
export async function cerrarTicket(
  entrada: CierreDeTicket,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<CambioDeTicket> {
  const ticket = await ticketParaLaAccion(ctx, entrada, 'CERRAR');
  await guardar(ctx.tx, ticket, { estado: 'CERRADO', cerradoEn: ahora });
  await anotarEnElHistorial(ctx, ticket, { tipo: 'CIERRE', estadoNuevo: 'CERRADO' }, ahora);

  const estado = await cambioDeEstado(ctx.tx, ticket.estado, 'CERRADO');
  ctx.anotarEvento({
    descripcion: `Cerró el ticket ${ticket.folio}`,
    entidadTipo: 'Ticket',
    entidadId: ticket.id,
    entidadFolio: ticket.folio,
    datosAntes: estado.antes,
    datosDespues: estado.despues,
  });
  return { id: ticket.id, folio: ticket.folio, cambio: 'Soporte cerró el ticket.' };
}

/**
 * «Reabrir», de quien registró el ticket (RN-120): uno resuelto vuelve a «En atención», con el
 * mismo responsable. Se borran la fecha de la solución y su cumplimiento: cuentan los de la
 * solución siguiente.
 */
export async function reabrirTicket(
  entrada: ReaperturaDeTicket,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<CambioDeTicket> {
  const ticket = await ticketParaLaAccion(ctx, entrada, 'REABRIR');
  await guardar(ctx.tx, ticket, { estado: 'EN_ATENCION', resueltoEn: null, cumplioSolucion: null });
  await anotarEnElHistorial(
    ctx,
    ticket,
    { tipo: 'REAPERTURA', contenido: entrada.motivo, estadoNuevo: 'EN_ATENCION' },
    ahora,
  );

  const estado = await cambioDeEstado(ctx.tx, ticket.estado, 'EN_ATENCION');
  ctx.anotarEvento({
    descripcion: `Reabrió el ticket ${ticket.folio}`,
    entidadTipo: 'Ticket',
    entidadId: ticket.id,
    entidadFolio: ticket.folio,
    datosAntes: estado.antes,
    datosDespues: { ...estado.despues, motivo: entrada.motivo },
  });
  return { id: ticket.id, folio: ticket.folio, cambio: 'Quien registró el ticket lo reabrió.' };
}

/**
 * El ticket que recibe un adjunto (K.4; supuestos de K.4 en docs/05-reglas-de-negocio.md, sección
 * 9). Quien no ve el ticket recibe «no encontrado»; adjuntan solo quien lo registró y soporte con
 * `soporte.gestionar` sobre su unidad, mientras el ticket no está cerrado. Aumenta la versión del
 * ticket, como un comentario, en la transacción de la carga: si la carga falla, no cambia nada.
 */
export async function tomarTicketParaAdjuntar(
  ctx: ContextoDeServicio,
  ticketId: string,
): Promise<{ id: string; folio: string; unidadId: string }> {
  const ticket = await ctx.tx.ticket.findUnique({
    where: { id: ticketId },
    select: {
      id: true,
      folio: true,
      estado: true,
      version: true,
      creadoPorId: true,
      unidadId: true,
      unidad: { select: { ruta: true } },
    },
  });
  if (!ticket || !puedeVerElTicket(ctx.usuario, ticket)) {
    throw new ErrorNoEncontrado(`Ticket ${ticketId} inexistente o fuera del alcance`);
  }
  if (
    ticket.creadoPorId !== ctx.usuario.id &&
    !estaEnAlcance(ctx.usuario, PERMISO_PARA_GESTIONAR, ticket.unidad.ruta)
  ) {
    throw new ErrorDeNegocio('Solo quien registró el ticket y soporte adjuntan archivos.');
  }
  if (!admiteAdjuntos(ticket.estado)) {
    const actual = await etiquetaDelEstadoDeTicket(ctx.tx, ticket.estado);
    throw new ErrorDeNegocio(`El ticket está «${actual}»: ya no admite adjuntos.`);
  }
  await guardar(ctx.tx, ticket, {});
  return { id: ticket.id, folio: ticket.folio, unidadId: ticket.unidadId };
}

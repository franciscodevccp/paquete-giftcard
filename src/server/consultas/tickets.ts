import { z } from 'zod';

import type { Prisma, TipoEventoTicket } from '@/generated/prisma/client';
import type { TonoDeEstado } from '@/lib/estados';
import type { ConfiguracionDeListado, ParametrosDeListado } from '@/lib/listados';
import {
  plazoDelListado,
  plazosDelTicket,
  type PlazoDelListado,
  type PlazoDelTicket,
} from '@/lib/niveles-de-servicio';
import { formatoDeDocumento, type VistaDeDocumento } from '@/lib/repositorio-de-documentos';
import {
  accionesPosibles,
  admiteAdjuntos,
  ESTADOS_AL_RESPONDER,
  ESTADOS_DE_TICKET,
  NIVELES,
  NIVELES_DE_TICKET,
  nombreDelNivel,
  type AccionDeTicket,
  type NivelDeTicket,
} from '@/lib/tickets';
import { db } from '@/server/db';
import { ErrorSinPermiso } from '@/server/errores';
import { leerParametros } from '@/server/parametros';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import {
  estaEnAlcance,
  exigirPermiso,
  tienePermiso,
  unidadesEnAlcance,
} from '@/server/permisos/verificar';
import { condicionDeResponsables } from '@/server/servicios/tickets';

import { opcionesDeCatalogo } from './catalogos';
import { etiquetasDeEstados, type EtiquetaDeEstado } from './estados';

/**
 * Tickets de soporte (K.3 a K.7 y K.9): «Mis tickets», la gestión de soporte y el detalle de cada
 * ticket. El alcance de un ticket es la unidad de quien lo registró (docs/03): quien lo registró lo
 * ve con `soporte.crear_ticket`, y soporte ve los de su alcance con `soporte.ver_todos` o
 * `soporte.gestionar`. Para los demás no existe.
 */

const PERMISO_PARA_REGISTRAR: ClaveDePermiso = 'soporte.crear_ticket';
const PERMISOS_DE_SOPORTE: readonly ClaveDePermiso[] = ['soporte.ver_todos', 'soporte.gestionar'];
const PERMISO_PARA_GESTIONAR: ClaveDePermiso = 'soporte.gestionar';

type Opcion = { valor: string; etiqueta: string };
export type Nivel = { codigo: NivelDeTicket; nombre: string; tono: TonoDeEstado };
export type Estado = { codigo: string } & EtiquetaDeEstado;

const nombreDe = (unidad: { codigo: string; nombre: string }) =>
  `${unidad.codigo} · ${unidad.nombre}`;

function esIdentificador(id: string): boolean {
  return z.uuid().safeParse(id).success;
}

function nivelDe(codigo: NivelDeTicket): Nivel {
  return { codigo, nombre: NIVELES[codigo].nombre, tono: NIVELES[codigo].tono };
}

function estadoDe(etiquetas: Map<string, EtiquetaDeEstado>, codigo: string): Estado {
  return { codigo, ...(etiquetas.get(codigo) ?? { etiqueta: codigo, tono: 'neutro' }) };
}

/** Si el usuario ve los tickets de soporte de alguna unidad. */
export function esDeSoporte(usuario: ContextoDeUsuario): boolean {
  return PERMISOS_DE_SOPORTE.some((permiso) => tienePermiso(usuario, permiso));
}

/** Los tickets de soporte del alcance del usuario: su unidad está en el de ver todos o gestionar. */
function ticketsDeSuAlcance(usuario: ContextoDeUsuario): Prisma.TicketWhereInput {
  const alcances = PERMISOS_DE_SOPORTE.filter((permiso) => tienePermiso(usuario, permiso)).map(
    (permiso): Prisma.TicketWhereInput => ({ unidad: unidadesEnAlcance(usuario, permiso) }),
  );
  return alcances.length > 0 ? { OR: alcances } : { id: { in: [] } };
}

/** Los tickets que el usuario ve: los que registró y los de su alcance de soporte. */
function ticketsVisibles(usuario: ContextoDeUsuario): Prisma.TicketWhereInput {
  const condiciones: Prisma.TicketWhereInput[] = [ticketsDeSuAlcance(usuario)];
  if (tienePermiso(usuario, PERMISO_PARA_REGISTRAR)) condiciones.push({ creadoPorId: usuario.id });
  return { OR: condiciones };
}

/** Permiso con que la pantalla lee las etiquetas de los estados: cualquiera de los de soporte. */
function permisoDeLectura(usuario: ContextoDeUsuario): ClaveDePermiso {
  return (
    [PERMISO_PARA_REGISTRAR, ...PERMISOS_DE_SOPORTE].find((permiso) =>
      tienePermiso(usuario, permiso),
    ) ?? PERMISO_PARA_REGISTRAR
  );
}

// Listados (`/soporte` y `/soporte/gestion`)

const ORDENES = ['creado', 'nivel', 'estado'] as const;

/** «Mis tickets»: los que registró el usuario. */
export const LISTADO_DE_MIS_TICKETS = {
  ordenes: ORDENES,
  ordenPorDefecto: 'creado',
  direccionPorDefecto: 'desc',
  filtros: { estado: ESTADOS_DE_TICKET, nivel: NIVELES_DE_TICKET },
} as const satisfies ConfiguracionDeListado<string, string>;

/** «Gestión de tickets»: los del alcance de soporte. */
export const LISTADO_DE_GESTION_DE_TICKETS = {
  ordenes: ORDENES,
  ordenPorDefecto: 'creado',
  direccionPorDefecto: 'desc',
  filtros: {
    estado: ESTADOS_DE_TICKET,
    nivel: NIVELES_DE_TICKET,
    categoria: 'identificador',
    /** `mios`: a cargo del usuario; `sin`: sin responsable. */
    responsable: ['mios', 'sin'],
    /** Tickets sin resolver con un plazo pendiente vencido, o con sus plazos pendientes a tiempo. */
    plazo: ['vencidos', 'en_plazo'],
  },
} as const satisfies ConfiguracionDeListado<string, string>;

export type OrdenDeTickets = (typeof ORDENES)[number];
/** La búsqueda (`q`) es por folio o título, sin distinguir mayúsculas. */
export type ParametrosDeMisTickets = ParametrosDeListado<
  OrdenDeTickets,
  keyof typeof LISTADO_DE_MIS_TICKETS.filtros
>;
export type ParametrosDeGestionDeTickets = ParametrosDeListado<
  OrdenDeTickets,
  keyof typeof LISTADO_DE_GESTION_DE_TICKETS.filtros
>;

export type FilaDeTicket = {
  id: string;
  folio: string;
  titulo: string;
  nivel: Nivel;
  estado: Estado;
  categoria: string;
  responsable: string | null;
  registradoPor: string;
  unidad: string;
  creadoEn: Date;
  /**
   * El plazo que corre (K.10 a K.13): el de respuesta mientras soporte no responde, y después el de
   * solución. Null si el ticket se registró antes de la tabla de niveles.
   */
  plazo: PlazoDelListado | null;
};

/** Las columnas de los vencimientos y su cumplimiento, para los plazos del ticket. */
const COLUMNAS_DE_LOS_PLAZOS = {
  respuestaVenceEn: true,
  respuestaPlazoCantidad: true,
  respuestaPlazoUnidad: true,
  solucionVenceEn: true,
  solucionPlazoCantidad: true,
  solucionPlazoUnidad: true,
  cumplioRespuesta: true,
  cumplioSolucion: true,
} as const satisfies Prisma.TicketSelect;

/** Estados de un ticket que todavía no se resuelve: sus plazos pendientes corren. */
const SIN_RESOLVER = ['ABIERTO', 'EN_ATENCION', 'EN_ESPERA_USUARIO'] as const;

/**
 * Filtro «Plazo» de la gestión: un ticket sin resolver está vencido si soporte no respondió y pasó
 * el vencimiento de la respuesta, o si pasó el de la solución; si no, está en plazo. Un ticket
 * registrado antes de la tabla de niveles no tiene plazos y no aparece con este filtro.
 */
function condicionDelPlazo(plazo: string | undefined, ahora: Date): Prisma.TicketWhereInput {
  if (plazo !== 'vencidos' && plazo !== 'en_plazo') return {};
  const vencido: Prisma.TicketWhereInput = {
    OR: [
      { primeraRespuestaEn: null, respuestaVenceEn: { lt: ahora } },
      { solucionVenceEn: { lt: ahora } },
    ],
  };
  return {
    estado: { in: [...SIN_RESOLVER] },
    solucionVenceEn: { not: null },
    ...(plazo === 'vencidos' ? vencido : { NOT: vencido }),
  };
}

function ordenDeTickets(
  orden: OrdenDeTickets,
  direccion: 'asc' | 'desc',
): Prisma.TicketOrderByWithRelationInput[] {
  // El nivel y el estado se ordenan como los declara la base: de Crítico a Bajo, y de Abierto a
  // Cerrado.
  if (orden === 'nivel') return [{ nivel: direccion }, { creadoEn: 'desc' }, { id: 'desc' }];
  if (orden === 'estado') return [{ estado: direccion }, { creadoEn: 'desc' }, { id: 'desc' }];
  return [{ creadoEn: direccion }, { id: direccion }];
}

function busquedaDeTickets(busqueda: string): Prisma.TicketWhereInput {
  const texto = busqueda.trim();
  if (!texto) return {};
  return {
    OR: [
      { folio: { contains: texto.replace(/\s+/g, ''), mode: 'insensitive' } },
      { titulo: { contains: texto, mode: 'insensitive' } },
    ],
  };
}

async function listar(
  usuario: ContextoDeUsuario,
  where: Prisma.TicketWhereInput,
  parametros: { orden: OrdenDeTickets; direccion: 'asc' | 'desc'; pagina: number; tamano: number },
  ahora: Date,
): Promise<{ filas: FilaDeTicket[]; total: number }> {
  const [total, tickets, etiquetas] = await Promise.all([
    db.ticket.count({ where }),
    db.ticket.findMany({
      where,
      orderBy: ordenDeTickets(parametros.orden, parametros.direccion),
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: {
        id: true,
        folio: true,
        titulo: true,
        nivel: true,
        estado: true,
        creadoEn: true,
        ...COLUMNAS_DE_LOS_PLAZOS,
        categoria: { select: { nombre: true } },
        responsable: { select: { name: true } },
        creadoPor: { select: { name: true } },
        unidad: { select: { codigo: true, nombre: true } },
      },
    }),
    etiquetasDeEstados(usuario, permisoDeLectura(usuario), 'TICKET'),
  ]);
  return {
    total,
    filas: tickets.map((ticket) => ({
      id: ticket.id,
      folio: ticket.folio,
      titulo: ticket.titulo,
      nivel: nivelDe(ticket.nivel),
      estado: estadoDe(etiquetas, ticket.estado),
      categoria: ticket.categoria.nombre,
      responsable: ticket.responsable?.name ?? null,
      registradoPor: ticket.creadoPor.name,
      unidad: nombreDe(ticket.unidad),
      creadoEn: ticket.creadoEn,
      plazo: plazoDelListado(ticket, ahora),
    })),
  };
}

/** «Mis tickets» (K.3, K.5): los que registró el usuario, con los filtros y el orden pedidos. */
export async function listarMisTickets(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeMisTickets,
  ahora: Date = new Date(),
): Promise<{ filas: FilaDeTicket[]; total: number }> {
  exigirPermiso(usuario, PERMISO_PARA_REGISTRAR);
  const { filtros } = parametros;
  return listar(
    usuario,
    {
      AND: [
        { creadoPorId: usuario.id },
        busquedaDeTickets(parametros.busqueda),
        filtros.estado ? { estado: filtros.estado as (typeof ESTADOS_DE_TICKET)[number] } : {},
        filtros.nivel ? { nivel: filtros.nivel as NivelDeTicket } : {},
      ],
    },
    parametros,
    ahora,
  );
}

/**
 * «Gestión de tickets» (K.3 a K.7, K.10 a K.13): los tickets del alcance de soporte, de todas las
 * personas, con los filtros y el orden pedidos.
 */
export async function listarTicketsDeSoporte(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeGestionDeTickets,
  ahora: Date = new Date(),
): Promise<{ filas: FilaDeTicket[]; total: number }> {
  if (!esDeSoporte(usuario)) throw new ErrorSinPermiso('soporte.ver_todos');
  const { filtros } = parametros;
  return listar(
    usuario,
    {
      AND: [
        ticketsDeSuAlcance(usuario),
        busquedaDeTickets(parametros.busqueda),
        filtros.estado ? { estado: filtros.estado as (typeof ESTADOS_DE_TICKET)[number] } : {},
        filtros.nivel ? { nivel: filtros.nivel as NivelDeTicket } : {},
        filtros.categoria ? { categoriaId: filtros.categoria } : {},
        filtros.responsable === 'mios' ? { responsableId: usuario.id } : {},
        filtros.responsable === 'sin' ? { responsableId: null } : {},
        condicionDelPlazo(filtros.plazo, ahora),
      ],
    },
    parametros,
    ahora,
  );
}

/** Opciones de los filtros de los listados: los estados con su etiqueta vigente y las categorías. */
export async function opcionesDeLosListadosDeTickets(usuario: ContextoDeUsuario): Promise<{
  estados: Opcion[];
  niveles: Opcion[];
  categorias: Opcion[];
}> {
  const permiso = permisoDeLectura(usuario);
  const [etiquetas, categorias] = await Promise.all([
    etiquetasDeEstados(usuario, permiso, 'TICKET'),
    opcionesDeCatalogo(usuario, permiso, 'CATEGORIA_TICKET'),
  ]);
  return {
    estados: ESTADOS_DE_TICKET.map((codigo) => ({
      valor: codigo,
      etiqueta: estadoDe(etiquetas, codigo).etiqueta,
    })),
    niveles: NIVELES_DE_TICKET.map((codigo) => ({
      valor: codigo,
      etiqueta: NIVELES[codigo].nombre,
    })),
    categorias,
  };
}

/** Datos de la mesa de ayuda que muestra «Mis tickets» (K.2, K.8): su correo y su horario. */
export async function datosDeLaMesaDeAyuda(): Promise<{ inicio: string; fin: string }> {
  const valores = await leerParametros(['soporte.horario_inicio', 'soporte.horario_fin']);
  return { inicio: valores['soporte.horario_inicio'], fin: valores['soporte.horario_fin'] };
}

// Registro (`/soporte/nuevo`)

/** Las categorías activas, para registrar una incidencia (K.4). */
export async function categoriasParaRegistrar(usuario: ContextoDeUsuario): Promise<Opcion[]> {
  return opcionesDeCatalogo(usuario, PERMISO_PARA_REGISTRAR, 'CATEGORIA_TICKET');
}

/**
 * Tamaño máximo de cada adjunto, para revisarlo en el navegador al elegirlo (K.4): el parámetro
 * `documento.tamano_max_mb`. El servidor lo comprueba igual al recibir el archivo.
 */
export async function tamanoMaximoDeAdjuntos(usuario: ContextoDeUsuario): Promise<number> {
  exigirPermiso(usuario, PERMISO_PARA_REGISTRAR);
  const parametros = await leerParametros(['documento.tamano_max_mb']);
  return parametros['documento.tamano_max_mb'];
}

// Detalle (`/soporte/[id]`)

export type EventoDeTicket = {
  id: string;
  tipo: TipoEventoTicket;
  /** Qué pasó, con las palabras de la pantalla: «Respuesta de soporte», «Reclasificación»… */
  titulo: string;
  autor: string;
  fecha: Date;
  /** El comentario, la respuesta, la solución o el motivo. */
  contenido: string | null;
  /** Cómo se presenta el contenido: un motivo o una solución, o el texto sin más. */
  etiquetaDelContenido: 'Motivo' | 'Solución' | null;
  /** Los cambios del evento: «Estado: Abierto → En atención», «Responsable: Ana Soto»… */
  cambios: string[];
};

export type DetalleDeTicket = {
  id: string;
  folio: string;
  titulo: string;
  /** El usuario registró el ticket. */
  propio: boolean;
  descripcion: string;
  nivel: Nivel;
  estado: Estado;
  categoria: string;
  registradoPor: { nombre: string; cargo: string | null; correo: string };
  unidad: string;
  responsable: string | null;
  creadoEn: Date;
  primeraRespuestaEn: Date | null;
  resueltoEn: Date | null;
  cerradoEn: Date | null;
  /**
   * Plazo de respuesta y de solución, con su vencimiento y su indicador de cumplimiento (K.10 a
   * K.13). Null si el ticket se registró antes de la tabla de niveles.
   */
  plazos: { respuesta: PlazoDelTicket; solucion: PlazoDelTicket } | null;
  version: number;
  /** Las acciones que el usuario puede hacer en el estado actual, en el orden en que se ofrecen. */
  acciones: AccionDeTicket[];
  /**
   * Personas que pueden quedar a cargo, salvo la actual, para «Asignar responsable»; vacío si no lo
   * ofrece.
   */
  responsables: Opcion[];
  /** Estados en que soporte deja el ticket al responder, con sus etiquetas vigentes. */
  estadosAlResponder: Opcion[];
  /** Historial de atención y cierre, del más antiguo al más reciente (K.7). */
  historial: EventoDeTicket[];
  /** Adjuntos del ticket, del más antiguo al más reciente (K.4). */
  adjuntos: AdjuntoDelTicket[];
  /** Quien registró el ticket, o soporte que lo atiende, le adjunta archivos mientras no está cerrado. */
  puedeAdjuntar: boolean;
  /** El usuario abre los adjuntos: tiene `soporte.crear_ticket` y ve el ticket. */
  puedeAbrirAdjuntos: boolean;
  /** Tamaño máximo de cada archivo, del parámetro `documento.tamano_max_mb`. */
  tamanoMaximoMb: number;
};

/** Un adjunto del ticket, como lo muestra su detalle (K.4). */
export type AdjuntoDelTicket = {
  id: string;
  nombre: string;
  /** «PNG», «PDF». */
  formato: string;
  /** Cómo se muestra en la vista previa. */
  vista: VistaDeDocumento;
  tamanoBytes: number;
  subidoPor: string;
  subidoEn: Date;
};

const TITULOS_DE_EVENTOS: Record<TipoEventoTicket, string> = {
  CREACION: 'Registro del ticket',
  COMENTARIO: 'Comentario',
  RESPUESTA: 'Respuesta de soporte',
  ASIGNACION: 'Asignación del responsable',
  CAMBIO_NIVEL: 'Reclasificación',
  RESOLUCION: 'Solución',
  CIERRE: 'Cierre',
  REAPERTURA: 'Reapertura',
};

const ETIQUETAS_DEL_CONTENIDO: Partial<Record<TipoEventoTicket, 'Motivo' | 'Solución'>> = {
  CAMBIO_NIVEL: 'Motivo',
  REAPERTURA: 'Motivo',
  RESOLUCION: 'Solución',
};

/** Un ticket que el usuario ve: su folio, su título y si lo registró él. */
export type TicketVisible = { id: string; folio: string; titulo: string; propio: boolean };

/** Folio y título de un ticket que el usuario ve, o null si no existe o no lo ve. */
export async function buscarTicketVisible(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<TicketVisible | null> {
  if (!esIdentificador(id)) return null;
  const ticket = await db.ticket.findFirst({
    where: { AND: [{ id }, ticketsVisibles(usuario)] },
    select: { id: true, folio: true, titulo: true, creadoPorId: true },
  });
  if (!ticket) return null;
  return {
    id: ticket.id,
    folio: ticket.folio,
    titulo: ticket.titulo,
    propio: ticket.creadoPorId === usuario.id,
  };
}

/**
 * Detalle de un ticket que el usuario ve (K.5 a K.7, K.9): sus datos, su responsable, su historial
 * de atención y cierre, y las acciones que puede hacer. Null si no existe o no lo ve.
 */
export async function obtenerTicket(
  usuario: ContextoDeUsuario,
  id: string,
  ahora: Date = new Date(),
): Promise<DetalleDeTicket | null> {
  if (!esIdentificador(id)) return null;
  const ticket = await db.ticket.findFirst({
    where: { AND: [{ id }, ticketsVisibles(usuario)] },
    select: {
      id: true,
      folio: true,
      titulo: true,
      descripcion: true,
      nivel: true,
      estado: true,
      creadoPorId: true,
      responsableId: true,
      creadoEn: true,
      primeraRespuestaEn: true,
      resueltoEn: true,
      cerradoEn: true,
      ...COLUMNAS_DE_LOS_PLAZOS,
      version: true,
      categoria: { select: { nombre: true } },
      creadoPor: { select: { name: true, cargo: true, email: true } },
      unidad: { select: { codigo: true, nombre: true, ruta: true } },
      responsable: { select: { name: true } },
    },
  });
  if (!ticket) return null;

  const gestiona = estaEnAlcance(usuario, PERMISO_PARA_GESTIONAR, ticket.unidad.ruta);
  const posibles = accionesPosibles(ticket.estado, {
    esQuienLoRegistro:
      ticket.creadoPorId === usuario.id && tienePermiso(usuario, PERMISO_PARA_REGISTRAR),
    gestiona,
  });
  const [etiquetas, eventos, responsables, adjuntos, parametros] = await Promise.all([
    etiquetasDeEstados(usuario, permisoDeLectura(usuario), 'TICKET'),
    db.ticketEvento.findMany({
      where: { ticketId: ticket.id },
      orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        tipo: true,
        contenido: true,
        estadoAnterior: true,
        estadoNuevo: true,
        valorAnterior: true,
        valorNuevo: true,
        fecha: true,
        autor: { select: { name: true } },
      },
    }),
    posibles.includes('ASIGNAR')
      ? db.user.findMany({
          where: {
            AND: [
              condicionDeResponsables(ticket.unidad.ruta, ahora),
              ...(ticket.responsableId ? [{ id: { not: ticket.responsableId } }] : []),
            ],
          },
          orderBy: { name: 'asc' },
          select: { id: true, name: true },
        })
      : Promise.resolve([]),
    db.documento.findMany({
      where: { ticketId: ticket.id },
      orderBy: [{ subidoEn: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        nombreOriginal: true,
        mime: true,
        tamanoBytes: true,
        subidoEn: true,
        subidoPor: { select: { name: true } },
      },
    }),
    leerParametros(['documento.tamano_max_mb']),
  ]);
  const abreAdjuntos = tienePermiso(usuario, PERMISO_PARA_REGISTRAR);
  // «Asignar responsable» se ofrece si hay otra persona que pueda quedar a cargo.
  const acciones = posibles.filter((accion) => accion !== 'ASIGNAR' || responsables.length > 0);

  return {
    id: ticket.id,
    folio: ticket.folio,
    titulo: ticket.titulo,
    propio: ticket.creadoPorId === usuario.id,
    descripcion: ticket.descripcion,
    nivel: nivelDe(ticket.nivel),
    estado: estadoDe(etiquetas, ticket.estado),
    categoria: ticket.categoria.nombre,
    registradoPor: {
      nombre: ticket.creadoPor.name,
      cargo: ticket.creadoPor.cargo,
      correo: ticket.creadoPor.email,
    },
    unidad: nombreDe(ticket.unidad),
    responsable: ticket.responsable?.name ?? null,
    creadoEn: ticket.creadoEn,
    primeraRespuestaEn: ticket.primeraRespuestaEn,
    resueltoEn: ticket.resueltoEn,
    cerradoEn: ticket.cerradoEn,
    plazos: plazosDelTicket(ticket, ahora),
    version: ticket.version,
    acciones,
    responsables: responsables.map((persona) => ({ valor: persona.id, etiqueta: persona.name })),
    estadosAlResponder: ESTADOS_AL_RESPONDER.map((codigo) => ({
      valor: codigo,
      etiqueta: estadoDe(etiquetas, codigo).etiqueta,
    })),
    historial: eventos.map((evento) => ({
      id: evento.id,
      tipo: evento.tipo,
      titulo: TITULOS_DE_EVENTOS[evento.tipo],
      autor: evento.autor.name,
      fecha: evento.fecha,
      contenido: evento.contenido,
      etiquetaDelContenido: ETIQUETAS_DEL_CONTENIDO[evento.tipo] ?? null,
      cambios: cambiosDelEvento(evento, etiquetas),
    })),
    adjuntos: adjuntos.map((adjunto) => ({
      id: adjunto.id,
      nombre: adjunto.nombreOriginal,
      ...formatoDeDocumento(adjunto.mime),
      tamanoBytes: adjunto.tamanoBytes,
      subidoPor: adjunto.subidoPor?.name ?? 'Plataforma',
      subidoEn: adjunto.subidoEn,
    })),
    puedeAdjuntar:
      abreAdjuntos &&
      admiteAdjuntos(ticket.estado) &&
      (ticket.creadoPorId === usuario.id || gestiona),
    puedeAbrirAdjuntos: abreAdjuntos,
    tamanoMaximoMb: parametros['documento.tamano_max_mb'],
  };
}

/** Los cambios de un evento del historial, en palabras. */
function cambiosDelEvento(
  evento: {
    tipo: TipoEventoTicket;
    estadoAnterior: string | null;
    estadoNuevo: string | null;
    valorAnterior: string | null;
    valorNuevo: string | null;
  },
  etiquetas: Map<string, EtiquetaDeEstado>,
): string[] {
  const cambios: string[] = [];
  if (evento.estadoAnterior && evento.estadoNuevo) {
    cambios.push(
      `Estado: ${estadoDe(etiquetas, evento.estadoAnterior).etiqueta} → ${estadoDe(etiquetas, evento.estadoNuevo).etiqueta}`,
    );
  }
  if (evento.tipo === 'CAMBIO_NIVEL' && evento.valorAnterior && evento.valorNuevo) {
    cambios.push(
      `Nivel: ${nombreDelNivel(evento.valorAnterior)} → ${nombreDelNivel(evento.valorNuevo)}`,
    );
  } else if (evento.valorNuevo) {
    cambios.push(
      evento.valorAnterior
        ? `Responsable: ${evento.valorAnterior} → ${evento.valorNuevo}`
        : `Responsable: ${evento.valorNuevo}`,
    );
  }
  return cambios;
}

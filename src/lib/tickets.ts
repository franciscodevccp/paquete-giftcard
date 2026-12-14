import { z } from 'zod';

import { esquemaDeCarga } from './documentos';
import type { TonoDeEstado } from './estados';
import { motivoEscrito } from './estados-de-tarjeta';
import { formatearEntero } from './formato';

/**
 * Tickets de soporte (K.3 a K.7 y K.9; RN-115 a RN-121 y supuestos de T10.1 en
 * docs/05-reglas-de-negocio.md, sección 9). Lo comparten las pantallas y las acciones: el mismo
 * esquema valida en el navegador y en el servidor, y la misma regla decide qué acción se ofrece y
 * cuál se acepta.
 */

export const NIVELES_DE_TICKET = ['CRITICO', 'ALTO', 'MEDIO', 'BAJO'] as const;
export type NivelDeTicket = (typeof NIVELES_DE_TICKET)[number];

export const ESTADOS_DE_TICKET = [
  'ABIERTO',
  'EN_ATENCION',
  'EN_ESPERA_USUARIO',
  'RESUELTO',
  'CERRADO',
] as const;
export type EstadoDeTicket = (typeof ESTADOS_DE_TICKET)[number];

/**
 * Nombre, color y definición de cada nivel (K.9). Las bases nombran los cuatro niveles, pero no los
 * definen: las definiciones son un supuesto de T10.1, y la pantalla de registro las muestra para
 * que quien registra proponga el nivel (RN-115).
 */
export const NIVELES: Record<
  NivelDeTicket,
  { nombre: string; tono: TonoDeEstado; definicion: string }
> = {
  CRITICO: {
    nombre: 'Crítico',
    tono: 'peligro',
    definicion:
      'La plataforma no está disponible, o una función esencial no se puede usar y no hay otra forma de hacer el trabajo.',
  },
  ALTO: {
    nombre: 'Alto',
    tono: 'advertencia',
    definicion:
      'Una función importante falla, pero se puede seguir trabajando con una alternativa temporal.',
  },
  MEDIO: {
    nombre: 'Medio',
    tono: 'informacion',
    definicion:
      'Una función secundaria falla o no se comporta como se espera, con poco efecto en el trabajo diario.',
  },
  BAJO: {
    nombre: 'Bajo',
    tono: 'neutro',
    definicion: 'Consultas, dudas de uso, solicitudes de mejora o errores menores.',
  },
};

/** Nombre visible de un nivel, o el código si no es uno de los cuatro. */
export function nombreDelNivel(nivel: string): string {
  return NIVELES[nivel as NivelDeTicket]?.nombre ?? nivel;
}

/** Largos del título y de la descripción (supuestos de T10.1). La base tiene el mismo `CHECK`. */
export const LARGO_DEL_TITULO = { minimo: 5, maximo: 150 } as const;
export const LARGO_DE_LA_DESCRIPCION = { minimo: 10, maximo: 4000 } as const;
/** Largo máximo de un comentario, una respuesta o una solución. */
export const LARGO_MAXIMO_DEL_TEXTO = 4000;

const titulo = z
  .string()
  .trim()
  .min(
    LARGO_DEL_TITULO.minimo,
    `El título debe tener al menos ${LARGO_DEL_TITULO.minimo} caracteres.`,
  )
  .max(
    LARGO_DEL_TITULO.maximo,
    `El título puede tener hasta ${LARGO_DEL_TITULO.maximo} caracteres.`,
  );

const descripcion = z
  .string()
  .trim()
  .min(
    LARGO_DE_LA_DESCRIPCION.minimo,
    `Describa el problema en al menos ${LARGO_DE_LA_DESCRIPCION.minimo} caracteres.`,
  )
  .max(
    LARGO_DE_LA_DESCRIPCION.maximo,
    `La descripción puede tener hasta ${formatearEntero(LARGO_DE_LA_DESCRIPCION.maximo)} caracteres.`,
  );

/** Un comentario, una respuesta o una solución: obligatorio, hasta 4.000 caracteres. */
function textoObligatorio(faltante: string) {
  return z
    .string()
    .trim()
    .min(1, faltante)
    .max(
      LARGO_MAXIMO_DEL_TEXTO,
      `El texto puede tener hasta ${formatearEntero(LARGO_MAXIMO_DEL_TEXTO)} caracteres.`,
    );
}

const ticketId = z.uuid('Falta el ticket.');
const version = z.number().int().min(0);

/** «Registrar incidencia» (K.4, K.9; RN-115): el nivel lo propone quien la registra. */
export const esquemaDeTicket = z.object({
  titulo,
  descripcion,
  nivel: z.enum(NIVELES_DE_TICKET, 'Elija el nivel del incidente.'),
  categoriaId: z.uuid('Elija la categoría.'),
});

export type TicketNuevo = z.output<typeof esquemaDeTicket>;
export type TicketEscrito = z.input<typeof esquemaDeTicket>;

/**
 * «Agregar comentario», de quien registró el ticket (K.5). El comentario y la respuesta se suman a la
 * conversación sin depender de lo que se vio en la pantalla: no piden la versión del ticket, para no
 * perder lo escrito si otra persona escribió antes (supuesto de T10.1).
 */
export const esquemaDeComentario = z.object({
  ticketId,
  contenido: textoObligatorio('Escriba el comentario.'),
});

export type ComentarioDeTicket = z.output<typeof esquemaDeComentario>;

/** Estados en que soporte deja el ticket al responder (RN-120). */
export const ESTADOS_AL_RESPONDER = ['EN_ATENCION', 'EN_ESPERA_USUARIO'] as const;

/** «Responder», de soporte (K.5): la respuesta y el estado en que queda el ticket. */
export const esquemaDeRespuesta = z.object({
  ticketId,
  contenido: textoObligatorio('Escriba la respuesta.'),
  estado: z.enum(ESTADOS_AL_RESPONDER, 'Elija el estado en que queda el ticket.'),
});

export type RespuestaDeTicket = z.output<typeof esquemaDeRespuesta>;

/** «Asignar responsable», de soporte (K.6). */
export const esquemaDeAsignacionDeTicket = z.object({
  ticketId,
  version,
  responsableId: z.uuid('Elija al responsable.'),
});

export type AsignacionDeTicket = z.output<typeof esquemaDeAsignacionDeTicket>;

/** «Reclasificar», de soporte (K.9; RN-115): otro nivel, con motivo. */
export const esquemaDeReclasificacion = z.object({
  ticketId,
  version,
  nivel: z.enum(NIVELES_DE_TICKET, 'Elija el nivel nuevo.'),
  motivo: motivoEscrito,
});

export type ReclasificacionDeTicket = z.output<typeof esquemaDeReclasificacion>;

/** «Resolver», de soporte (K.7; RN-119): la solución queda en el historial. */
export const esquemaDeResolucion = z.object({
  ticketId,
  version,
  solucion: textoObligatorio('Describa la solución.'),
});

export type ResolucionDeTicket = z.output<typeof esquemaDeResolucion>;

/** «Cerrar», de soporte (K.7): un ticket resuelto. */
export const esquemaDeCierre = z.object({ ticketId, version });

export type CierreDeTicket = z.output<typeof esquemaDeCierre>;

/** «Reabrir», de quien registró el ticket (RN-120): uno resuelto, con motivo. */
export const esquemaDeReapertura = z.object({ ticketId, version, motivo: motivoEscrito });

export type ReaperturaDeTicket = z.output<typeof esquemaDeReapertura>;

export type AccionDeTicket =
  'COMENTAR' | 'REABRIR' | 'ASIGNAR' | 'RESPONDER' | 'RECLASIFICAR' | 'RESOLVER' | 'CERRAR';

/** Estados de un ticket que sigue en atención: admiten comentarios, respuestas y cambios. */
const EN_CURSO: readonly EstadoDeTicket[] = ['ABIERTO', 'EN_ATENCION', 'EN_ESPERA_USUARIO'];

/**
 * Estados en que se puede hacer cada acción (RN-120; supuestos de T10.1). Un ticket resuelto solo
 * se reabre o se cierra, y uno cerrado ya no cambia.
 */
export const ESTADOS_QUE_ADMITEN: Record<AccionDeTicket, readonly EstadoDeTicket[]> = {
  COMENTAR: EN_CURSO,
  ASIGNAR: EN_CURSO,
  RESPONDER: EN_CURSO,
  RECLASIFICAR: EN_CURSO,
  RESOLVER: EN_CURSO,
  REABRIR: ['RESUELTO'],
  CERRAR: ['RESUELTO'],
};

/** Quién hace cada acción: quien registró el ticket, o soporte con `soporte.gestionar`. */
export const ACCIONES_DE_QUIEN_REGISTRA: readonly AccionDeTicket[] = ['COMENTAR', 'REABRIR'];
export const ACCIONES_DE_SOPORTE: readonly AccionDeTicket[] = [
  'ASIGNAR',
  'RESPONDER',
  'RECLASIFICAR',
  'RESOLVER',
  'CERRAR',
];

/** Si el estado admite la acción. */
export function admite(accion: AccionDeTicket, estado: string): boolean {
  return (ESTADOS_QUE_ADMITEN[accion] as readonly string[]).includes(estado);
}

/**
 * Las acciones que ofrece el detalle del ticket, en este orden: las de quien lo registró y, con
 * `soporte.gestionar` sobre su unidad, las de soporte. El servidor revisa lo mismo al recibirlas.
 */
export function accionesPosibles(
  estado: string,
  quien: { esQuienLoRegistro: boolean; gestiona: boolean },
): AccionDeTicket[] {
  const propias = quien.esQuienLoRegistro ? ACCIONES_DE_QUIEN_REGISTRA : [];
  const deSoporte = quien.gestiona ? ACCIONES_DE_SOPORTE : [];
  return [...propias, ...deSoporte].filter((accion) => admite(accion, estado));
}

/** Nombre visible de cada acción, con las palabras de la pantalla de gestión (docs/06). */
export const NOMBRES_DE_ACCIONES: Record<AccionDeTicket, string> = {
  COMENTAR: 'Agregar comentario',
  REABRIR: 'Reabrir',
  ASIGNAR: 'Asignar responsable',
  RESPONDER: 'Responder',
  RECLASIFICAR: 'Reclasificar',
  RESOLVER: 'Resolver',
  CERRAR: 'Cerrar',
};

/**
 * Las rutas de la unidad y de sus superiores, de la más alta a la propia: `/nac/r08/rf-041/` da
 * `/nac/`, `/nac/r08/` y `/nac/r08/rf-041/`. Un permiso con alcance en cualquiera de ellas cubre la
 * unidad.
 */
export function rutasQueContienen(ruta: string): string[] {
  const partes = ruta.split('/').filter((parte) => parte !== '');
  return partes.map((_, indice) => `/${partes.slice(0, indice + 1).join('/')}/`);
}

/**
 * Un adjunto de un ticket (K.4; supuestos de K.4 en docs/05-reglas-de-negocio.md, sección 9): el
 * archivo, el ticket y cómo llegó, con las reglas del archivo de un documento. El tipo de documento
 * lo pone la plataforma: «Adjunto de ticket».
 */
export const esquemaDeAdjuntoDeTicket = z.object({
  archivo: esquemaDeCarga.shape.archivo,
  vinculo: z.literal('TICKET', { error: 'Falta el ticket.' }),
  vinculoId: z.uuid('Falta el ticket.'),
  origen: esquemaDeCarga.shape.origen,
  giro: esquemaDeCarga.shape.giro,
});

export type AdjuntoDeTicket = z.output<typeof esquemaDeAdjuntoDeTicket>;

/** Un ticket admite adjuntos mientras no está cerrado (K.4). */
export function admiteAdjuntos(estado: string): boolean {
  return estado !== 'CERRADO';
}

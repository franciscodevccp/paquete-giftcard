/**
 * Estados configurables (L.4, C.8; docs/04-modelo-de-datos.md, «Catálogos, estados, transiciones y
 * parámetros»). Lo comparten las pantallas y el servidor.
 */

/** Tonos de la etiqueta de estado (src/components/comunes/etiqueta-estado.tsx). */
export const TONOS_DE_ESTADO = [
  'neutro',
  'informacion',
  'exito',
  'advertencia',
  'peligro',
] as const;
export type TonoDeEstado = (typeof TONOS_DE_ESTADO)[number];

/** Nombre de cada tono en el formulario de un estado y en la bitácora. */
export const NOMBRES_DE_TONO: Record<TonoDeEstado, string> = {
  neutro: 'Gris',
  informacion: 'Azul',
  exito: 'Verde',
  advertencia: 'Ámbar',
  peligro: 'Rojo',
};

/** Entidades con estado, en el orden de la pantalla de estados. */
export const ENTIDADES_CON_ESTADO = [
  'TARJETA',
  'ASIGNACION',
  'RENDICION',
  'GASTO',
  'TICKET',
] as const;
export type EntidadConEstado = (typeof ENTIDADES_CON_ESTADO)[number];

export const NOMBRES_DE_ENTIDAD: Record<EntidadConEstado, string> = {
  TARJETA: 'Tarjeta',
  ASIGNACION: 'Asignación',
  RENDICION: 'Rendición',
  GASTO: 'Gasto',
  TICKET: 'Ticket',
};

import { definirAccion } from './cliente';
import { accionesDeDocumentos } from './definiciones/documentos';
import { accionesDeMantenciones } from './definiciones/mantenciones';

/**
 * Descarga y vista previa de los documentos (RN-103) y de los adjuntos de los tickets (K.4), y
 * descarga de los informes de disponibilidad (K.15). No es un módulo de acciones de servidor (`'use server'`): las llaman solo
 * las rutas de src/app/api/documentos/[id]/ y src/app/api/disponibilidad/[id]/, que entregan el
 * archivo, como las exportaciones.
 */
export const descargarDocumento = definirAccion(accionesDeDocumentos.descargarDocumento);
export const verDocumento = definirAccion(accionesDeDocumentos.verDocumento);
export const verAdjuntoDeTicket = definirAccion(accionesDeDocumentos.verAdjuntoDeTicket);
export const descargarAdjuntoDeTicket = definirAccion(
  accionesDeDocumentos.descargarAdjuntoDeTicket,
);
export const descargarInformeDeDisponibilidad = definirAccion(
  accionesDeMantenciones.descargarInformeDeDisponibilidad,
);

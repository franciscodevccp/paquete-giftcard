import { definirAccion } from './cliente';
import { accionesDeDocumentos } from './definiciones/documentos';
import { accionesDeMantenciones } from './definiciones/mantenciones';

/**
 * Descarga y vista previa de los documentos (RN-103), y descarga de los informes de
 * disponibilidad (K.15). No es un módulo de acciones de servidor (`'use server'`): las llaman solo
 * las rutas de src/app/api/documentos/[id]/ y src/app/api/disponibilidad/[id]/, que entregan el
 * archivo, como las exportaciones.
 */
export const descargarDocumento = definirAccion(accionesDeDocumentos.descargarDocumento);
export const verDocumento = definirAccion(accionesDeDocumentos.verDocumento);
export const descargarInformeDeDisponibilidad = definirAccion(
  accionesDeMantenciones.descargarInformeDeDisponibilidad,
);

import { definirAccion } from './cliente';
import { accionesDeDocumentos } from './definiciones/documentos';

/**
 * Descarga y vista previa de los documentos (RN-103). No es un módulo de acciones de servidor
 * (`'use server'`): las llama solo la ruta de src/app/api/documentos/[id]/, que entrega el archivo,
 * como las exportaciones.
 */
export const descargarDocumento = definirAccion(accionesDeDocumentos.descargarDocumento);
export const verDocumento = definirAccion(accionesDeDocumentos.verDocumento);

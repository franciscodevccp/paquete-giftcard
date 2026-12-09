import { definirAccion } from './cliente';
import { accionesDeDocumentos } from './definiciones/documentos';

/**
 * Descarga de los documentos (O.4, RN-103). No es un módulo de acciones de servidor (`'use server'`):
 * la llama solo la ruta de src/app/api/documentos/, que entrega el archivo, como las exportaciones.
 */
export const descargarDocumento = definirAccion(accionesDeDocumentos.descargarDocumento);

import { definirAccion } from './cliente';
import { accionesDeCargaDeDocumentos } from './definiciones/carga-de-documentos';

/**
 * Carga de documentos (E.4, E.5) y adjuntos de los tickets (K.4). No es un módulo de acciones de
 * servidor (`'use server'`): las llama solo la ruta `POST /api/documentos`, que recibe archivos de
 * hasta `documento.tamano_max_mb`, más de lo que admite una acción de servidor.
 */
export const cargarDocumento = definirAccion(accionesDeCargaDeDocumentos.cargarDocumento);
export const adjuntarAlTicket = definirAccion(accionesDeCargaDeDocumentos.adjuntarAlTicket);

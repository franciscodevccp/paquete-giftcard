import { definirAccion } from './cliente';
import { accionesDeCargaDeDocumentos } from './definiciones/carga-de-documentos';

/**
 * Carga de documentos (E.4, E.5) y de sus versiones nuevas (I.8). No es un módulo de acciones de
 * servidor (`'use server'`): las llaman solo las rutas `POST /api/documentos` y
 * `POST /api/documentos/[id]/versiones`, que reciben archivos de hasta `documento.tamano_max_mb`,
 * más de lo que admite una acción de servidor.
 */
export const cargarDocumento = definirAccion(accionesDeCargaDeDocumentos.cargarDocumento);
export const nuevaVersionDeDocumento = definirAccion(
  accionesDeCargaDeDocumentos.nuevaVersionDeDocumento,
);

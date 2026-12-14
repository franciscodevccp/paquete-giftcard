'use server';

import { definirAccion } from './cliente';
import { accionesDeDocumentos } from './definiciones/documentos';

/**
 * Acciones de servidor de los documentos: verificar un código desde la pantalla (O.4) y anular un
 * documento o un respaldo (I.8).
 */
export const verificarDocumento = definirAccion(accionesDeDocumentos.verificarDocumento);
export const anularDocumento = definirAccion(accionesDeDocumentos.anularDocumento);
export const anularRespaldo = definirAccion(accionesDeDocumentos.anularRespaldo);

'use server';

import { definirAccion } from './cliente';
import { accionesDeDocumentos } from './definiciones/documentos';

/** Acciones de servidor de los documentos (O.4): verificar un código desde la pantalla. */
export const verificarDocumento = definirAccion(accionesDeDocumentos.verificarDocumento);

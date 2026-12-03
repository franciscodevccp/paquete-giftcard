import { definirAccion } from './cliente';
import { accionesDeAuditoria } from './definiciones/auditoria';

/**
 * Exportaciones a Excel (B.3, B.4). No es un módulo de acciones de servidor (`'use server'`): las
 * llaman solo las rutas de src/app/api/exportaciones/, que arman el archivo con las filas.
 */
export const exportarBitacora = definirAccion(accionesDeAuditoria.exportarBitacora);
export const exportarAccesos = definirAccion(accionesDeAuditoria.exportarAccesos);

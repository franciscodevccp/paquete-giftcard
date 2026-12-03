import { z } from 'zod';

import { leerParametrosDeListado, type ConfiguracionDeListado } from '@/lib/listados';
import { LISTADO_DE_ACCESOS, LISTADO_DE_LA_BITACORA } from '@/server/consultas/auditoria';
import { exportarAccesos, exportarBitacora } from '@/server/servicios/exportaciones';

import type { DefinicionDeAccion } from '../cliente';

/**
 * Acciones de la auditoría (B.3, B.4): exportar la bitácora y el registro de accesos a Excel. Exigen
 * `auditoria.exportar`, y el servicio exige además el permiso para consultar lo que se exporta.
 * Tienen el límite de uso de las exportaciones (docs/08-seguridad.md, sección 9).
 */

function definicion<E, S>(def: DefinicionDeAccion<E, S>): DefinicionDeAccion<E, S> {
  return def;
}

/**
 * Los filtros llegan como los parámetros de la URL de la pantalla, y se leen igual que en ella: un
 * valor desconocido se descarta y nunca llega a la consulta.
 */
function filtrosDe<O extends string, F extends string>(
  configuracion: ConfiguracionDeListado<O, F>,
) {
  return z
    .record(z.string(), z.string())
    .transform((parametros) => leerParametrosDeListado(parametros, configuracion));
}

export const accionesDeAuditoria = {
  exportarBitacora: definicion({
    modulo: 'auditoria',
    accion: 'EXPORTAR',
    descripcion: 'Exportó la bitácora de auditoría',
    permiso: 'auditoria.exportar',
    esquema: filtrosDe(LISTADO_DE_LA_BITACORA),
    servicio: exportarBitacora,
    limite: 'exportacion',
  }),
  exportarAccesos: definicion({
    modulo: 'auditoria',
    accion: 'EXPORTAR',
    descripcion: 'Exportó el registro de accesos',
    permiso: 'auditoria.exportar',
    esquema: filtrosDe(LISTADO_DE_ACCESOS),
    servicio: exportarAccesos,
    limite: 'exportacion',
  }),
};

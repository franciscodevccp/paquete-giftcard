import {
  esquemaDeExportacionDeReporte,
  exportarReporte,
} from '@/server/servicios/exportacion-de-reportes';

import type { DefinicionDeAccion } from '../cliente';

/**
 * Acciones de los reportes (H.12, H.13): exportar un reporte a Excel o a PDF. Exige
 * `reportes.exportar`, y el servicio exige además `reportes.ver`, el permiso de la pantalla. Tiene el
 * límite de uso de las exportaciones (docs/08-seguridad.md, sección 9) y hasta 30 segundos para leer
 * las filas, el plazo de una exportación de 30.000 filas (docs/07-arquitectura-y-stack.md).
 */

function definicion<E, S>(def: DefinicionDeAccion<E, S>): DefinicionDeAccion<E, S> {
  return def;
}

export const PLAZO_DE_LA_EXPORTACION = 30_000;

export const accionesDeReportes = {
  exportarReporte: definicion({
    modulo: 'reportes',
    accion: 'EXPORTAR',
    descripcion: 'Exportó un reporte',
    permiso: 'reportes.exportar',
    esquema: esquemaDeExportacionDeReporte,
    servicio: exportarReporte,
    limite: 'exportacion',
    tiempoMaximo: PLAZO_DE_LA_EXPORTACION,
  }),
};

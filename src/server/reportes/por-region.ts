import { REGIONES } from '@/lib/regiones';
import { db } from '@/server/db';

import { definirReporte } from './definicion';
import {
  agruparMovimientos,
  cifrasEnCero,
  columnasDelResumen,
  leerMovimientos,
  PERIODO_DEL_RESUMEN,
  type CifrasDelResumen,
} from './resumen-de-movimientos';

/**
 * Reporte por región (H.9; docs/05-reglas-de-negocio.md, sección 10): el mismo resumen del reporte
 * por período (src/server/reportes/resumen-de-movimientos.ts), con una fila por cada región de las
 * unidades del reporte, también la que no tuvo movimientos. Cada movimiento cuenta en la región de
 * su unidad. La Dirección Nacional no tiene región: lo que custodia, como las tarjetas adquiridas
 * que todavía no se distribuyen, va en su propia fila, para que el total coincida con el del reporte
 * por período. Cada región lleva al reporte por residencia o programa de esa región, con el mismo
 * período.
 */

type FilaDeRegion = CifrasDelResumen & {
  /** El código de la región, o null para las unidades sin región. */
  codigo: string | null;
  region: string;
  /** El reporte por residencia o programa con esta región y este período. */
  detalle: string | null;
};

/** La fila de las unidades sin región, que en el árbol es solo la Dirección Nacional (docs/03). */
export const FILA_SIN_REGION = 'Dirección Nacional';

/** Clave interna del grupo de las unidades sin región: no es un código de región. */
const SIN_REGION = 'nacional';

export const REPORTE_POR_REGION = definirReporte<FilaDeRegion>({
  tipo: 'resumen',
  clave: 'por-region',
  titulo: 'Reporte por región',
  descripcion:
    'Por cada región, las tarjetas adquiridas y asignadas y las rendiciones enviadas, con sus montos, entre las fechas del período.',
  requisitos: ['H.9'],
  periodo: PERIODO_DEL_RESUMEN,
  columnas: [
    {
      clave: 'region',
      titulo: 'Región',
      tipo: 'texto',
      valor: (fila) => fila.region,
      enlace: (fila) => fila.detalle,
      ordenable: true,
    },
    ...columnasDelResumen<FilaDeRegion>(),
  ],
  ordenPorDefecto: { clave: 'region', direccion: 'asc' },
  claveDeFila: (fila) => fila.codigo ?? SIN_REGION,

  async resumir(entrada) {
    const unidades = await db.unidadOrganizacional.findMany({
      where: entrada.unidades,
      select: { id: true, regionCodigo: true },
    });
    if (unidades.length === 0) return [];
    const regionDe = new Map(unidades.map((unidad) => [unidad.id, unidad.regionCodigo]));
    const porRegion = agruparMovimientos(
      await leerMovimientos(entrada),
      (aporte) => regionDe.get(aporte.unidadId) ?? SIN_REGION,
    );

    const { desde, hasta, unidad } = entrada.comunes;
    const enElReporte = new Set(unidades.map((fila) => fila.regionCodigo ?? SIN_REGION));
    const filas: FilaDeRegion[] = REGIONES.filter((region) => enElReporte.has(region.codigo)).map(
      (region) => {
        const parametros = new URLSearchParams({
          ...(desde ? { desde } : {}),
          ...(hasta ? { hasta } : {}),
          region: region.codigo,
          ...(unidad ? { unidad } : {}),
        });
        return {
          codigo: region.codigo,
          region: region.nombre,
          detalle: `/reportes/por-residencia-o-programa?${parametros.toString()}`,
          ...(porRegion.get(region.codigo) ?? cifrasEnCero()),
        };
      },
    );
    if (enElReporte.has(SIN_REGION)) {
      filas.push({
        codigo: null,
        region: FILA_SIN_REGION,
        detalle: null,
        ...(porRegion.get(SIN_REGION) ?? cifrasEnCero()),
      });
    }
    return filas;
  },
});

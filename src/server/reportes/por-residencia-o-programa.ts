import { nombreDeRegion } from '@/lib/regiones';
import { NOMBRES_DE_TIPO } from '@/lib/unidades';
import { PERMISO_DE_REPORTES } from '@/server/consultas/reportes';
import { db } from '@/server/db';
import { exigirPermiso } from '@/server/permisos/verificar';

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
 * Reporte por Residencia Familiar o Programa de Familias de Acogida (H.10; docs/05-reglas-de-
 * negocio.md, sección 10): el mismo resumen del reporte por período (src/server/reportes/
 * resumen-de-movimientos.ts), con una fila por cada residencia familiar y cada programa de familias
 * de acogida de las unidades del reporte. Una residencia o un programa no tiene unidades que dependan
 * de él (`SUPERIORES_PERMITIDOS`, src/lib/unidades.ts): cada movimiento cuenta en su propia unidad.
 * Lo que custodian la Dirección Nacional y las direcciones regionales está en los reportes por
 * período y por región. Una unidad desactivada aparece solo si tuvo movimientos en el período.
 */

const TIPOS = ['RESIDENCIA_FAMILIAR', 'PROGRAMA_FAE'] as const;

type TipoDeResidenciaOPrograma = (typeof TIPOS)[number];

type FilaDeResidenciaOPrograma = CifrasDelResumen & {
  unidadId: string;
  unidad: string;
  tipo: string;
  region: string | null;
};

type Filtro = 'tipoDeUnidad';

export const REPORTE_POR_RESIDENCIA_O_PROGRAMA = definirReporte<
  FilaDeResidenciaOPrograma,
  Filtro
>({
  tipo: 'resumen',
  clave: 'por-residencia-o-programa',
  titulo: 'Reporte por Residencia Familiar o Programa de Familias de Acogida',
  descripcion:
    'Por cada residencia familiar y cada programa de familias de acogida, las tarjetas adquiridas y asignadas y las rendiciones enviadas, con sus montos, entre las fechas del período.',
  requisitos: ['H.10'],
  periodo: PERIODO_DEL_RESUMEN,
  filtros: {
    tipoDeUnidad: {
      etiqueta: 'Tipo de unidad',
      tipo: 'lista',
      valores: TIPOS,
      opciones: (usuario) => {
        exigirPermiso(usuario, PERMISO_DE_REPORTES);
        return Promise.resolve(TIPOS.map((tipo) => ({ valor: tipo, etiqueta: NOMBRES_DE_TIPO[tipo] })));
      },
    },
  },
  columnas: [
    {
      clave: 'unidad',
      titulo: 'Residencia o programa',
      tipo: 'texto',
      valor: (fila) => fila.unidad,
      ordenable: true,
    },
    {
      clave: 'tipo',
      titulo: 'Tipo de unidad',
      tipo: 'texto',
      valor: (fila) => fila.tipo,
      ordenable: true,
    },
    {
      clave: 'region',
      titulo: 'Región',
      tipo: 'texto',
      valor: (fila) => fila.region,
      ordenable: true,
    },
    ...columnasDelResumen<FilaDeResidenciaOPrograma>(),
  ],
  ordenPorDefecto: { clave: 'unidad', direccion: 'asc' },
  claveDeFila: (fila) => fila.unidadId,

  async resumir(entrada) {
    const elegido = entrada.filtros.tipoDeUnidad as TipoDeResidenciaOPrograma | undefined;
    // Solo las residencias y los programas: lo de las direcciones no se lee.
    const residencias = {
      AND: [entrada.unidades, { tipo: elegido ? elegido : { in: [...TIPOS] } }],
    };
    const unidades = await db.unidadOrganizacional.findMany({
      where: residencias,
      select: {
        id: true,
        codigo: true,
        nombre: true,
        tipo: true,
        regionCodigo: true,
        activa: true,
      },
    });
    if (unidades.length === 0) return [];
    const porUnidad = agruparMovimientos(
      await leerMovimientos({ ...entrada, unidades: residencias }),
      (aporte) => aporte.unidadId,
    );
    return unidades
      .filter((unidad) => unidad.activa || porUnidad.has(unidad.id))
      .map((unidad) => ({
        unidadId: unidad.id,
        unidad: `${unidad.codigo} · ${unidad.nombre}`,
        tipo: NOMBRES_DE_TIPO[unidad.tipo],
        region: nombreDeRegion(unidad.regionCodigo),
        ...(porUnidad.get(unidad.id) ?? cifrasEnCero()),
      }));
  },
});

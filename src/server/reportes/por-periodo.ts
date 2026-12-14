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
 * Reporte por período (H.8; docs/05-reglas-de-negocio.md, sección 10): mes a mes, las tarjetas
 * adquiridas y asignadas y las rendiciones enviadas, con sus montos (src/server/reportes/
 * resumen-de-movimientos.ts). Hay una fila por mes, desde el del primer movimiento hasta el del
 * último dentro del período; un mes sin movimientos entre ellos aparece en cero.
 */

type FilaDelMes = CifrasDelResumen & {
  /** «2026-11». */
  clave: string;
  /** El primer día del mes, a medianoche UTC, como una fecha sin hora. */
  mes: Date;
};

/** Los meses desde `primero` hasta `ultimo`, los dos incluidos, como «AAAA-MM». */
export function mesesEntre(primero: string, ultimo: string): string[] {
  const [anioInicial = 0, mesInicial = 1] = primero.split('-').map(Number);
  const meses: string[] = [];
  for (let indice = 0; ; indice += 1) {
    const fecha = new Date(Date.UTC(anioInicial, mesInicial - 1 + indice, 1));
    const clave = `${fecha.getUTCFullYear()}-${String(fecha.getUTCMonth() + 1).padStart(2, '0')}`;
    if (clave > ultimo) return meses;
    meses.push(clave);
  }
}

/** El primer día de un mes «AAAA-MM», a medianoche UTC. */
function primerDia(clave: string): Date {
  const [anio = 0, mes = 1] = clave.split('-').map(Number);
  return new Date(Date.UTC(anio, mes - 1, 1));
}

export const REPORTE_POR_PERIODO = definirReporte<FilaDelMes>({
  tipo: 'resumen',
  clave: 'por-periodo',
  titulo: 'Reporte por período',
  descripcion:
    'Mes a mes, las tarjetas adquiridas y asignadas y las rendiciones enviadas, con sus montos, entre las fechas del período.',
  requisitos: ['H.8'],
  periodo: PERIODO_DEL_RESUMEN,
  columnas: [
    {
      clave: 'mes',
      titulo: 'Mes',
      tipo: 'mes',
      valor: (fila) => fila.mes,
      ordenable: true,
    },
    ...columnasDelResumen<FilaDelMes>(),
  ],
  ordenPorDefecto: { clave: 'mes', direccion: 'asc' },
  claveDeFila: (fila) => fila.clave,

  async resumir(entrada) {
    const porMes = agruparMovimientos(await leerMovimientos(entrada), (aporte) => aporte.mes);
    const claves = [...porMes.keys()].sort();
    const [primero] = claves;
    const ultimo = claves.at(-1);
    if (primero === undefined || ultimo === undefined) return [];
    return mesesEntre(primero, ultimo).map((clave) => ({
      clave,
      mes: primerDia(clave),
      ...(porMes.get(clave) ?? cifrasEnCero()),
    }));
  },
});

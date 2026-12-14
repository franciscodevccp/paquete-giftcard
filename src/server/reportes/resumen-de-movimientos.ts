import { diaEnChile } from '@/lib/fechas';
import { claveDelMes } from '@/lib/mantenciones';
import { db } from '@/server/db';

import type { ColumnaDeReporte, EntradaDeReporte, PeriodoDeReporte } from './definicion';
import { ESTADOS_VIGENTES } from './tarjetas-asignadas';

/**
 * El resumen de los reportes por período, por región y por residencia o programa (H.8, H.9 y H.10;
 * docs/05-reglas-de-negocio.md, sección 10): cuántas tarjetas se adquirieron y se asignaron, cuántas
 * rendiciones se enviaron, y sus montos. Cada movimiento se cuenta en su fecha y en su unidad, como
 * en el reporte que lo detalla, para que las cifras coincidan (RN-129):
 *
 * - Adquisición: la fecha de adquisición y la unidad que hoy custodia la tarjeta, con el monto
 *   asignado de la tarjeta, como el reporte de tarjetas adquiridas (H.1).
 * - Asignación: la fecha de asignación y la unidad de destino, con el monto de cada tarjeta al
 *   asignarla, sin las anuladas ni las tarjetas que salieron de su asignación, como el reporte de
 *   tarjetas asignadas (H.3).
 * - Rendición enviada: la fecha de su envío y la unidad de la rendición, con el total declarado, en
 *   cualquier estado posterior al envío (T4.4).
 *
 * Los montos aceptados y rechazados (T5.2) y los reintegros (T6.2) se suman cuando existan.
 */

/** Las cifras del resumen de un grupo: un mes, una región o una unidad. */
export type CifrasDelResumen = {
  adquiridas: number;
  montoAdquirido: number;
  asignadas: number;
  montoAsignado: number;
  rendiciones: number;
  montoRendido: number;
};

export function cifrasEnCero(): CifrasDelResumen {
  return {
    adquiridas: 0,
    montoAdquirido: 0,
    asignadas: 0,
    montoAsignado: 0,
    rendiciones: 0,
    montoRendido: 0,
  };
}

/** El período de los tres reportes: cada movimiento con su propia fecha. */
export const PERIODO_DEL_RESUMEN: PeriodoDeReporte = {
  referencia:
    'la fecha de cada movimiento (la adquisición de la tarjeta, su asignación y el envío de la rendición)',
  tipo: 'movimiento',
};

/** Las columnas del resumen, después de la que nombra el grupo. Todas se totalizan (RN-126). */
export function columnasDelResumen<F extends CifrasDelResumen>(): ColumnaDeReporte<F>[] {
  const columna = (
    clave: keyof CifrasDelResumen,
    titulo: string,
    tipo: 'entero' | 'monto',
  ): ColumnaDeReporte<F> => ({
    clave,
    titulo,
    tipo,
    valor: (fila) => fila[clave],
    ordenable: true,
    totalizar: true,
  });
  return [
    columna('adquiridas', 'Tarjetas adquiridas', 'entero'),
    columna('montoAdquirido', 'Monto adquirido', 'monto'),
    columna('asignadas', 'Tarjetas asignadas', 'entero'),
    columna('montoAsignado', 'Monto asignado', 'monto'),
    columna('rendiciones', 'Rendiciones enviadas', 'entero'),
    columna('montoRendido', 'Monto rendido', 'monto'),
  ];
}

/** Lo que un movimiento, o un grupo de movimientos iguales, suma a las cifras de su unidad y su mes. */
export type Aporte = {
  unidadId: string;
  /** «2026-11». */
  mes: string;
  cifras: Partial<CifrasDelResumen>;
};

/** El mes de un día sin hora, que llega a medianoche UTC. */
function mesDelDia(dia: Date): string {
  return claveDelMes({ anio: dia.getUTCFullYear(), mes: dia.getUTCMonth() + 1 });
}

/** El mes de Chile de un instante. */
function mesDelInstante(instante: Date): string {
  return claveDelMes(diaEnChile(instante));
}

/**
 * Los movimientos de las unidades del reporte en el período, listos para agruparse por mes, por
 * región o por unidad. El alcance y el período van dentro de cada consulta.
 */
export async function leerMovimientos(entrada: EntradaDeReporte): Promise<Aporte[]> {
  const { dia, instante } = entrada.periodos;
  const [adquisiciones, asignaciones, rendiciones] = await Promise.all([
    // Por unidad y por día: un grupo por fecha de adquisición, no una fila por tarjeta.
    db.tarjeta.groupBy({
      by: ['unidadCustodiaId', 'fechaAdquisicion'],
      where: { unidadCustodia: entrada.unidades, ...(dia ? { fechaAdquisicion: dia } : {}) },
      _count: { _all: true },
      _sum: { montoInicial: true },
    }),
    db.asignacionTarjeta.findMany({
      where: {
        activa: true,
        asignacion: {
          estado: { in: [...ESTADOS_VIGENTES] },
          unidadDestino: entrada.unidades,
          ...(instante ? { fechaAsignacion: instante } : {}),
        },
      },
      select: {
        monto: true,
        asignacion: { select: { unidadDestinoId: true, fechaAsignacion: true } },
      },
    }),
    // Enviada es la que tiene fecha de envío: en borrador o anulada no la tiene (`CHECK`).
    db.rendicion.findMany({
      where: { unidad: entrada.unidades, enviadaEn: instante ?? { not: null } },
      select: { unidadId: true, enviadaEn: true, totalDeclarado: true },
    }),
  ]);

  const aportes: Aporte[] = [];
  for (const grupo of adquisiciones) {
    aportes.push({
      unidadId: grupo.unidadCustodiaId,
      mes: mesDelDia(grupo.fechaAdquisicion),
      cifras: { adquiridas: grupo._count._all, montoAdquirido: grupo._sum.montoInicial ?? 0 },
    });
  }
  for (const { monto, asignacion } of asignaciones) {
    aportes.push({
      unidadId: asignacion.unidadDestinoId,
      mes: mesDelInstante(asignacion.fechaAsignacion),
      cifras: { asignadas: 1, montoAsignado: monto },
    });
  }
  for (const rendicion of rendiciones) {
    if (!rendicion.enviadaEn) continue;
    aportes.push({
      unidadId: rendicion.unidadId,
      mes: mesDelInstante(rendicion.enviadaEn),
      cifras: { rendiciones: 1, montoRendido: rendicion.totalDeclarado ?? 0 },
    });
  }
  return aportes;
}

/**
 * Suma los aportes por grupo: por mes, por región o por unidad. Un aporte cuyo grupo es null no
 * entra en ninguno.
 */
export function agruparMovimientos(
  aportes: readonly Aporte[],
  grupo: (aporte: Aporte) => string | null,
): Map<string, CifrasDelResumen> {
  const grupos = new Map<string, CifrasDelResumen>();
  for (const aporte of aportes) {
    const clave = grupo(aporte);
    if (clave === null) continue;
    const cifras = grupos.get(clave) ?? cifrasEnCero();
    for (const [nombre, valor] of Object.entries(aporte.cifras) as [
      keyof CifrasDelResumen,
      number,
    ][]) {
      cifras[nombre] += valor;
    }
    grupos.set(clave, cifras);
  }
  return grupos;
}

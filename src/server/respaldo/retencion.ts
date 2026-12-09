import { diaEnChile } from '@/lib/fechas';

/**
 * Retención de los respaldos de la base (I.9, K.20; docs/07-arquitectura-y-stack.md, «Respaldo y
 * recuperación»): 35 diarios y 24 mensuales.
 */
export const RETENCION_DE_RESPALDOS = { dias: 35, meses: 24 } as const;

export type Retencion = { dias: number; meses: number };

export type RespaldoParaRetener = {
  nombre: string;
  fecha: Date;
  /** Si tiene ficha: se volvió a leer y su huella coincidió al guardarlo. */
  verificado: boolean;
};

const UN_DIA = 24 * 60 * 60 * 1000;

/** El mes de Chile de un instante como un número correlativo, para restar meses. */
function mesDeChile(instante: Date): number {
  const { anio, mes } = diaEnChile(instante);
  return anio * 12 + mes - 1;
}

/**
 * Los respaldos que vencieron. Se conservan:
 *
 * - Los de los últimos `dias` días, contados desde `ahora`.
 * - El primero de cada mes de Chile, en los últimos `meses` meses, contando el mes en curso. Es el
 *   más antiguo de ese mes que se verificó, o el más antiguo si ninguno se verificó.
 *
 * Devuelve los nombres de los demás, del más antiguo al más reciente.
 */
export function respaldosVencidos(
  respaldos: readonly RespaldoParaRetener[],
  ahora: Date,
  retencion: Retencion = RETENCION_DE_RESPALDOS,
): string[] {
  const limiteDiario = ahora.getTime() - retencion.dias * UN_DIA;
  const mesActual = mesDeChile(ahora);
  const ordenados = [...respaldos].sort((a, b) => a.fecha.getTime() - b.fecha.getTime());

  const conservados = new Set<string>();
  const primeroDelMes = new Map<number, RespaldoParaRetener>();
  for (const respaldo of ordenados) {
    if (respaldo.fecha.getTime() > limiteDiario) conservados.add(respaldo.nombre);
    const mes = mesDeChile(respaldo.fecha);
    const elegido = primeroDelMes.get(mes);
    if (!elegido || (!elegido.verificado && respaldo.verificado)) {
      primeroDelMes.set(mes, respaldo);
    }
  }
  for (const [mes, respaldo] of primeroDelMes) {
    if (mesActual - mes < retencion.meses) conservados.add(respaldo.nombre);
  }

  return ordenados
    .filter((respaldo) => !conservados.has(respaldo.nombre))
    .map((respaldo) => respaldo.nombre);
}

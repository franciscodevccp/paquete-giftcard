import { z } from 'zod';

import type { TonoDeEstado } from './estados';
import { leerDia } from './fechas';
import { NIVELES_DE_TICKET } from './tickets';

/**
 * Niveles de servicio y feriados de soporte (K.8, K.10 a K.13; RN-116 a RN-119; supuestos de T10.2
 * en docs/05-reglas-de-negocio.md, sección 9): unidades, textos, esquemas e indicadores que comparten
 * las pantallas y el servidor.
 */

export const UNIDADES_DE_PLAZO = ['HORAS_HABILES', 'DIAS_HABILES'] as const;
export type UnidadDePlazo = (typeof UNIDADES_DE_PLAZO)[number];

/** Un plazo de la tabla de niveles de servicio: 4 horas hábiles, 3 días hábiles. */
export type Plazo = { cantidad: number; unidad: UnidadDePlazo };

const NOMBRES_DE_UNIDADES: Record<UnidadDePlazo, { una: string; varias: string }> = {
  HORAS_HABILES: { una: 'hora hábil', varias: 'horas hábiles' },
  DIAS_HABILES: { una: 'día hábil', varias: 'días hábiles' },
};

/** «4 horas hábiles», «1 día hábil». */
export function textoDelPlazo({ cantidad, unidad }: Plazo): string {
  const nombres = NOMBRES_DE_UNIDADES[unidad];
  return `${cantidad} ${cantidad === 1 ? nombres.una : nombres.varias}`;
}

/** Opciones de la unidad de un plazo, para los formularios. */
export const OPCIONES_DE_UNIDAD_DE_PLAZO: readonly { valor: UnidadDePlazo; etiqueta: string }[] = [
  { valor: 'HORAS_HABILES', etiqueta: 'Horas hábiles' },
  { valor: 'DIAS_HABILES', etiqueta: 'Días hábiles' },
];

/** Supuesto de T10.2: cada plazo es un número entero de 1 a 999 horas o días hábiles. */
export const CANTIDAD_MAXIMA_DE_UN_PLAZO = 999;

const cantidad = (plazo: string) =>
  z.coerce
    .number(`Ingrese el plazo de ${plazo}, un número de 1 a ${CANTIDAD_MAXIMA_DE_UN_PLAZO}.`)
    .int(`Ingrese el plazo de ${plazo} sin decimales.`)
    .min(1, `El plazo de ${plazo} va de 1 a ${CANTIDAD_MAXIMA_DE_UN_PLAZO}.`)
    .max(
      CANTIDAD_MAXIMA_DE_UN_PLAZO,
      `El plazo de ${plazo} va de 1 a ${CANTIDAD_MAXIMA_DE_UN_PLAZO}.`,
    );

const unidad = z.enum(UNIDADES_DE_PLAZO, 'Elija horas hábiles o días hábiles.');
const version = z.number().int().min(0);

/** «Editar» los plazos de un nivel de la tabla de niveles de servicio (K.10 a K.13; RN-116). */
export const esquemaDeNivelDeServicio = z.object({
  nivel: z.enum(NIVELES_DE_TICKET),
  version,
  respuestaCantidad: cantidad('respuesta'),
  respuestaUnidad: unidad,
  solucionCantidad: cantidad('solución'),
  solucionUnidad: unidad,
});

export type EdicionDeNivelDeServicio = z.output<typeof esquemaDeNivelDeServicio>;
export type NivelDeServicioEscrito = z.input<typeof esquemaDeNivelDeServicio>;

/** Supuesto de T10.2: el nombre de un feriado tiene de 3 a 100 caracteres. */
export const LARGO_DEL_NOMBRE_DE_FERIADO = { minimo: 3, maximo: 100 } as const;

const nombreDeFeriado = z
  .string()
  .trim()
  .min(
    LARGO_DEL_NOMBRE_DE_FERIADO.minimo,
    `Escriba el nombre del feriado, de al menos ${LARGO_DEL_NOMBRE_DE_FERIADO.minimo} caracteres.`,
  )
  .max(
    LARGO_DEL_NOMBRE_DE_FERIADO.maximo,
    `El nombre puede tener hasta ${LARGO_DEL_NOMBRE_DE_FERIADO.maximo} caracteres.`,
  );

/** Un día escrito «aaaa-mm-dd», como lo entrega el campo de fecha. */
const fechaDeFeriado = z
  .string()
  .trim()
  .refine((texto) => leerDia(texto) !== null, 'Elija la fecha del feriado.');

/** «Agregar feriado» (RN-117). */
export const esquemaDeFeriadoNuevo = z.object({ fecha: fechaDeFeriado, nombre: nombreDeFeriado });
export type FeriadoNuevo = z.output<typeof esquemaDeFeriadoNuevo>;

/**
 * «Editar» el nombre de un feriado. La fecha no cambia: si estaba mal, el feriado se desactiva y se
 * agrega el día correcto (supuesto de T10.2).
 */
export const esquemaDeEdicionDeFeriado = z.object({
  id: z.uuid(),
  version,
  nombre: nombreDeFeriado,
});
export type EdicionDeFeriado = z.output<typeof esquemaDeEdicionDeFeriado>;

/** «Desactivar» y «Reactivar» un feriado. */
export const esquemaDeEstadoDeFeriado = z.object({ id: z.uuid(), version, activo: z.boolean() });
export type EstadoDeFeriado = z.output<typeof esquemaDeEstadoDeFeriado>;

/** Indicador de cumplimiento de un plazo del ticket (K.10 a K.13; RN-119). */
export type IndicadorDePlazo = 'EN_PLAZO' | 'VENCIDO' | 'CUMPLIDO' | 'NO_CUMPLIDO';

export const INDICADORES_DE_PLAZO: Record<
  IndicadorDePlazo,
  { etiqueta: string; tono: TonoDeEstado }
> = {
  EN_PLAZO: { etiqueta: 'En plazo', tono: 'informacion' },
  VENCIDO: { etiqueta: 'Vencido', tono: 'peligro' },
  CUMPLIDO: { etiqueta: 'Cumplido', tono: 'exito' },
  NO_CUMPLIDO: { etiqueta: 'No cumplido', tono: 'peligro' },
};

/**
 * El indicador de un plazo del ticket (RN-119): cumplido o no, si soporte ya respondió o resolvió;
 * si no, vencido cuando `ahora` pasó el vencimiento, o en plazo.
 */
export function indicadorDelPlazo(
  vence: Date,
  cumplio: boolean | null,
  ahora: Date,
): IndicadorDePlazo {
  if (cumplio !== null) return cumplio ? 'CUMPLIDO' : 'NO_CUMPLIDO';
  return ahora.getTime() > vence.getTime() ? 'VENCIDO' : 'EN_PLAZO';
}

/** Los datos del ticket con que se muestran sus plazos. */
export type DatosDeLosPlazos = {
  respuestaVenceEn: Date | null;
  respuestaPlazoCantidad: number | null;
  respuestaPlazoUnidad: UnidadDePlazo | null;
  solucionVenceEn: Date | null;
  solucionPlazoCantidad: number | null;
  solucionPlazoUnidad: UnidadDePlazo | null;
  cumplioRespuesta: boolean | null;
  cumplioSolucion: boolean | null;
};

/** Un plazo del ticket, como lo muestra su detalle (K.10 a K.13). */
export type PlazoDelTicket = {
  /** El plazo máximo con que se calculó el vencimiento: «4 horas hábiles». */
  plazo: string;
  vence: Date;
  indicador: IndicadorDePlazo;
};

/**
 * El plazo de respuesta y el de solución de un ticket, con su indicador en `ahora`. Null si el
 * ticket se registró antes de la tabla de niveles (T10.2) y no tiene vencimientos.
 */
export function plazosDelTicket(
  ticket: DatosDeLosPlazos,
  ahora: Date,
): { respuesta: PlazoDelTicket; solucion: PlazoDelTicket } | null {
  const {
    respuestaVenceEn,
    respuestaPlazoCantidad,
    respuestaPlazoUnidad,
    solucionVenceEn,
    solucionPlazoCantidad,
    solucionPlazoUnidad,
  } = ticket;
  if (
    !respuestaVenceEn ||
    !respuestaPlazoCantidad ||
    !respuestaPlazoUnidad ||
    !solucionVenceEn ||
    !solucionPlazoCantidad ||
    !solucionPlazoUnidad
  ) {
    return null;
  }
  return {
    respuesta: {
      plazo: textoDelPlazo({ cantidad: respuestaPlazoCantidad, unidad: respuestaPlazoUnidad }),
      vence: respuestaVenceEn,
      indicador: indicadorDelPlazo(respuestaVenceEn, ticket.cumplioRespuesta, ahora),
    },
    solucion: {
      plazo: textoDelPlazo({ cantidad: solucionPlazoCantidad, unidad: solucionPlazoUnidad }),
      vence: solucionVenceEn,
      indicador: indicadorDelPlazo(solucionVenceEn, ticket.cumplioSolucion, ahora),
    },
  };
}

/** El plazo que muestra un listado de tickets. */
export type PlazoDelListado = {
  cual: 'Respuesta' | 'Solución';
  vence: Date;
  indicador: IndicadorDePlazo;
};

/**
 * El plazo que importa en un listado: el de respuesta mientras soporte no responde, y después el de
 * solución, que al resolver queda cumplido o no. Null si el ticket no tiene vencimientos.
 */
export function plazoDelListado(ticket: DatosDeLosPlazos, ahora: Date): PlazoDelListado | null {
  const plazos = plazosDelTicket(ticket, ahora);
  if (!plazos) return null;
  // Con vencimientos, la respuesta tiene su indicador de cumplimiento desde que soporte responde.
  return ticket.cumplioRespuesta === null
    ? { cual: 'Respuesta', vence: plazos.respuesta.vence, indicador: plazos.respuesta.indicador }
    : { cual: 'Solución', vence: plazos.solucion.vence, indicador: plazos.solucion.indicador };
}

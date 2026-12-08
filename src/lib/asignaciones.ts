import { z } from 'zod';

import { detalleDelMotivo } from './estados-de-tarjeta';
import { formatearEntero } from './formato';
import { aFechaSinHora, aTextoDeDia, dia } from './tarjetas';
import { LARGO_MAXIMO_DE_MOTIVO } from './validaciones';

/**
 * Asignación de tarjetas (D.1, D.2, D.4; RN-27 a RN-29, RN-33 y supuestos de T3.2 en
 * docs/05-reglas-de-negocio.md). Lo comparten el asistente, el diálogo de anulación y las acciones:
 * el mismo esquema valida en el navegador y en el servidor.
 */

/** Tarjetas por asignación: así se registra en una sola transacción breve, como un traspaso. */
export const MAXIMO_DE_TARJETAS_POR_ASIGNACION = 500;

/** Largo máximo del detalle de la finalidad y del de la anulación. */
export const LARGO_MAXIMO_DEL_DETALLE = LARGO_MAXIMO_DE_MOTIVO;

/** Pasos del asistente de `/asignaciones/nueva`: el paso va en la URL. */
export const PASOS_DE_LA_ASIGNACION = [
  { numero: 1, titulo: 'Tarjetas' },
  { numero: 2, titulo: 'Datos de la asignación' },
  { numero: 3, titulo: 'Confirmación' },
] as const;

export type NumeroDePaso = (typeof PASOS_DE_LA_ASIGNACION)[number]['numero'];

/** El paso pedido en la URL, o el primero si no es uno de los tres. */
export function pasoDeLaUrl(valor: string | string[] | undefined): NumeroDePaso {
  const numero = Number(Array.isArray(valor) ? valor[0] : valor);
  return numero === 2 || numero === 3 ? numero : 1;
}

/** Dirección de un paso del asistente, con la unidad de origen elegida. */
export function direccionDelPaso(paso: NumeroDePaso, origenId: string): string {
  const parametros = new URLSearchParams({ origen: origenId });
  if (paso !== 1) parametros.set('paso', String(paso));
  return `/asignaciones/nueva?${parametros.toString()}`;
}

/**
 * Código interno del beneficiario (D.2; supuesto S-02): de 2 a 10 letras, un guion y de 1 a 12
 * dígitos, como `NNA-000123`. Así el campo no admite un nombre ni un RUN. La base tiene el mismo
 * `CHECK`.
 */
export const FORMATO_DEL_CODIGO_DE_BENEFICIARIO = /^[A-Z]{2,10}-[0-9]{1,12}$/;

/** El código del beneficiario como se guarda: sin espacios y en mayúsculas. */
export function normalizarCodigoDeBeneficiario(codigo: string): string {
  return codigo.replace(/\s+/g, '').toUpperCase();
}

/** Beneficiario de una tarjeta: vacío si no corresponde, o su código interno. */
const codigoDeBeneficiario = z
  .string()
  .transform(normalizarCodigoDeBeneficiario)
  .refine(
    (codigo) => codigo === '' || FORMATO_DEL_CODIGO_DE_BENEFICIARIO.test(codigo),
    'Escriba solo el código interno del beneficiario, como NNA-000123: letras, un guion y números. No escriba su nombre ni su RUN.',
  );

/** Los datos del paso 2 del asistente: centro, responsable, finalidad y su detalle. */
export const esquemaDeDatosDeLaAsignacion = z.object({
  centroId: z.uuid('Elija el centro de responsabilidad.'),
  responsableId: z.uuid('Elija al responsable.'),
  finalidadId: z.uuid('Elija la finalidad de la asignación.'),
  /** Obligatorio si la finalidad es «Otro»: lo revisa el servidor, y el asistente lo avisa antes. */
  finalidadDetalle: detalleDelMotivo,
});

/** Cada tarjeta de la asignación, con el código de su beneficiario, si corresponde. */
export const esquemaDeTarjetaAsignada = z.object({
  tarjetaId: z.uuid('Elija las tarjetas de la lista.'),
  beneficiario: codigoDeBeneficiario,
});

/** Las tarjetas de la asignación: de 1 a 500, sin repetir. El paso 1 las revisa con este esquema. */
export const esquemaDeTarjetasDeLaAsignacion = z
  .array(esquemaDeTarjetaAsignada)
  .min(1, 'Elija al menos una tarjeta.')
  .max(
    MAXIMO_DE_TARJETAS_POR_ASIGNACION,
    `Una asignación lleva hasta ${MAXIMO_DE_TARJETAS_POR_ASIGNACION} tarjetas. Divídalas en varias asignaciones.`,
  )
  .refine(
    (tarjetas) => new Set(tarjetas.map((tarjeta) => tarjeta.tarjetaId)).size === tarjetas.length,
    'Hay una tarjeta repetida.',
  );

/** «Confirmar asignación» (RN-27 a RN-29). */
export const esquemaDeAsignacion = esquemaDeDatosDeLaAsignacion.extend({
  tarjetas: esquemaDeTarjetasDeLaAsignacion,
});

export type AsignacionNueva = z.output<typeof esquemaDeAsignacion>;
/** Lo que se escribe en el asistente, antes de validarlo. */
export type AsignacionEscrita = z.input<typeof esquemaDeAsignacion>;

/** «Anular asignación» (RN-08, RN-33): motivo de «Motivos de anulación de asignación». */
export const esquemaDeAnulacionDeAsignacion = z.object({
  asignacionId: z.uuid('Falta la asignación.'),
  version: z.number().int().min(0),
  motivoId: z.uuid('Elija el motivo de la anulación.'),
  detalle: detalleDelMotivo,
});

export type AnulacionDeAsignacion = z.output<typeof esquemaDeAnulacionDeAsignacion>;

/**
 * «Registrar entrega» (D.3, RN-30; supuestos de T3.3): el día de la entrega y quién entrega. Quién
 * recibe es el responsable de la asignación: no se elige.
 */
export const esquemaDeEntrega = z.object({
  asignacionId: z.uuid('Falta la asignación.'),
  version: z.number().int().min(0),
  fechaEntrega: dia('Ingrese la fecha de entrega.'),
  entregadoPorId: z.uuid('Elija quién entrega.'),
});

export type EntregaDeAsignacion = z.output<typeof esquemaDeEntrega>;

/** «Confirmar recepción» (D.3, RN-31): solo la asignación y la versión que se leyó. */
export const esquemaDeRecepcion = z.object({
  asignacionId: z.uuid('Falta la asignación.'),
  version: z.number().int().min(0),
});

export type RecepcionDeAsignacion = z.output<typeof esquemaDeRecepcion>;

const UN_DIA_EN_MILISEGUNDOS = 24 * 60 * 60 * 1000;

/**
 * Fecha límite de rendición (S-04): el día de la entrega, «aaaa-mm-dd», más el plazo en días
 * corridos. Devuelve el día como «aaaa-mm-dd»; los días son fechas sin hora, así que el cambio de
 * hora de Chile no los mueve.
 */
export function fechaLimiteDeRendicion(fechaEntrega: string, plazoDias: number): string {
  const entrega = aFechaSinHora(fechaEntrega);
  return aTextoDeDia(new Date(entrega.getTime() + plazoDias * UN_DIA_EN_MILISEGUNDOS));
}

/** «1 tarjeta», «12 tarjetas». */
export function cantidadDeTarjetas(cantidad: number): string {
  return cantidad === 1 ? '1 tarjeta' : `${formatearEntero(cantidad)} tarjetas`;
}

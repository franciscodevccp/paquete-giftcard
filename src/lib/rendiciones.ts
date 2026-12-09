import { z } from 'zod';

import { motivoEscrito } from './estados-de-tarjeta';
import { formatearEntero, formatearFechaCalendario } from './formato';
import { aFechaSinHora, dia, montoEnPesos } from './tarjetas';

/**
 * Rendición de gastos (E.1 a E.3; RN-32, RN-35, RN-36, RN-40, RN-47 y supuestos de T4.2 en
 * docs/05-reglas-de-negocio.md). Lo comparten los formularios, los diálogos y las acciones: el mismo
 * esquema valida en el navegador y en el servidor.
 */

/** Estados de una tarjeta entregada que admiten una rendición nueva (RN-32; supuestos de T4.2). */
export const ESTADOS_QUE_SE_RINDEN: readonly string[] = ['ASIGNADA', 'BLOQUEADA', 'VENCIDA'];

/** Estados de una rendición abierta: una tarjeta tiene a lo más una (RN-47). */
export const ESTADOS_ABIERTOS = ['BORRADOR', 'EN_REVISION', 'OBSERVADA'] as const;

/** Tipos de documento de un gasto (E.5), con su nombre visible. */
export const TIPOS_DE_DOCUMENTO = {
  BOLETA: 'Boleta',
  FACTURA: 'Factura',
  COMPROBANTE: 'Comprobante',
  OTRO: 'Otro',
} as const satisfies Record<string, string>;
export type TipoDeDocumento = keyof typeof TIPOS_DE_DOCUMENTO;

const CODIGOS_DE_TIPO = Object.keys(TIPOS_DE_DOCUMENTO) as [TipoDeDocumento, ...TipoDeDocumento[]];

/** Largos de la descripción (E.2) y del número de documento: supuestos de T4.2. */
export const LARGO_MINIMO_DE_DESCRIPCION = 3;
export const LARGO_MAXIMO_DE_DESCRIPCION = 500;
export const LARGO_MAXIMO_DE_NUMERO = 30;

const rendicionId = z.uuid('Falta la rendición.');
const gastoId = z.uuid('Falta el gasto.');
const version = z.number().int().min(0);

/** «Crear rendición» (E.1, RN-32): una tarjeta entregada a cargo de quien la crea. */
export const esquemaDeRendicionNueva = z.object({ tarjetaId: z.uuid('Elija la tarjeta.') });
export type RendicionNueva = z.output<typeof esquemaDeRendicionNueva>;

/** Los datos de un gasto (E.1 a E.3, RN-35): los mismos al agregarlo y al editarlo (RN-40). */
const datosDelGasto = {
  fechaUtilizacion: dia('Ingrese la fecha de utilización.'),
  descripcion: z
    .string('Ingrese la descripción del gasto.')
    .trim()
    .min(1, { error: 'Ingrese la descripción del gasto.', abort: true })
    .min(
      LARGO_MINIMO_DE_DESCRIPCION,
      `La descripción debe tener al menos ${LARGO_MINIMO_DE_DESCRIPCION} caracteres.`,
    )
    .max(
      LARGO_MAXIMO_DE_DESCRIPCION,
      `La descripción puede tener hasta ${LARGO_MAXIMO_DE_DESCRIPCION} caracteres.`,
    ),
  categoriaId: z.uuid('Elija la categoría.'),
  monto: montoEnPesos('Ingrese el monto del gasto.'),
  tipoDocumento: z.enum(CODIGOS_DE_TIPO, 'Elija el tipo de documento.'),
  /** Opcional: vacío o nulo se guarda como nulo. */
  numeroDocumento: z
    .preprocess(
      (valor) => (valor === null || valor === undefined ? '' : valor),
      z
        .string()
        .trim()
        .max(
          LARGO_MAXIMO_DE_NUMERO,
          `El número de documento puede tener hasta ${LARGO_MAXIMO_DE_NUMERO} caracteres.`,
        )
        .refine((numero) => !/[\r\n]/.test(numero), 'Escriba el número en una sola línea.'),
    )
    .transform((numero) => (numero === '' ? null : numero)),
};

/**
 * «Agregar gasto» (E.1). No compara la versión de la rendición: dos gastos agregados a la vez se
 * guardan los dos. Cada gasto sí aumenta esa versión, para que un envío o una anulación pedidos
 * antes pidan recargar.
 */
export const esquemaDeGastoNuevo = z.object({ rendicionId, ...datosDelGasto });
export type GastoNuevo = z.output<typeof esquemaDeGastoNuevo>;

/** «Editar» un gasto de un borrador (RN-40), con la versión del gasto. */
export const esquemaDeEdicionDeGasto = z.object({ gastoId, version, ...datosDelGasto });
export type EdicionDeGasto = z.output<typeof esquemaDeEdicionDeGasto>;

/** «Quitar» un gasto de un borrador (RN-40): una anulación lógica, con motivo escrito. */
export const esquemaDeGastoQuitado = z.object({ gastoId, version, motivo: motivoEscrito });
export type GastoQuitado = z.output<typeof esquemaDeGastoQuitado>;

/** «Anular» un borrador: con motivo escrito, y sus gastos quedan anulados con él. */
export const esquemaDeAnulacionDeRendicion = z.object({
  rendicionId,
  version,
  motivo: motivoEscrito,
});
export type AnulacionDeRendicion = z.output<typeof esquemaDeAnulacionDeRendicion>;

/** Tipo de rendición (RN-44), con los códigos del `enum` `TipoRendicion` de la base. */
export const TIPOS_DE_RENDICION = { PARCIAL: 'Parcial', FINAL: 'Final' } as const;
export type TipoDeRendicion = keyof typeof TIPOS_DE_RENDICION;

const datosDelEnvio = {
  tipo: z.enum(['PARCIAL', 'FINAL'], 'Elija si la rendición es parcial o final.'),
  sinMasGastos: z.boolean(),
};

/** RN-44: la final exige declarar que no habrá más gastos con la tarjeta. */
const declaraSiEsFinal = (envio: { tipo: TipoDeRendicion; sinMasGastos: boolean }) =>
  envio.tipo !== 'FINAL' || envio.sinMasGastos;
const DECLARACION_DE_LA_FINAL = {
  path: ['sinMasGastos'],
  message: 'Para enviar la rendición final, declare que no habrá más gastos con esta tarjeta.',
};

/**
 * «Enviar a revisión» (RN-43, RN-44; supuestos de T4.4): parcial o final, y la final con la
 * declaración de que no habrá más gastos con la tarjeta.
 */
export const esquemaDeEnvioDeRendicion = z
  .object({ rendicionId, version, ...datosDelEnvio })
  .refine(declaraSiEsFinal, DECLARACION_DE_LA_FINAL);
export type EnvioDeRendicion = z.output<typeof esquemaDeEnvioDeRendicion>;

/** Los campos del diálogo «Enviar a revisión»: la rendición y su versión las agrega el envío. */
export const formularioDeEnvioDeRendicion = z
  .object(datosDelEnvio)
  .refine(declaraSiEsFinal, DECLARACION_DE_LA_FINAL);

/**
 * Lo que impide enviar el borrador (RN-43), con el mismo mensaje en el detalle y en el servidor, o
 * null si se puede enviar: al menos un gasto registrado y, si el parámetro lo exige, un respaldo
 * vigente por gasto.
 */
export function impedimentoParaEnviar(datos: {
  folio: string;
  gastos: number;
  gastosSinRespaldo: number;
  exigeRespaldoPorGasto: boolean;
}): string | null {
  if (datos.gastos === 0) {
    return `La rendición ${datos.folio} no tiene gastos: agregue al menos uno antes de enviarla.`;
  }
  if (datos.exigeRespaldoPorGasto && datos.gastosSinRespaldo > 0) {
    const cuantos =
      datos.gastosSinRespaldo === 1
        ? '1 gasto no tiene respaldo'
        : `${formatearEntero(datos.gastosSinRespaldo)} gastos no tienen respaldo`;
    return `${cuantos}: adjunte al menos uno a cada gasto antes de enviar la rendición ${datos.folio}.`;
  }
  return null;
}

/** Días de Chile, «aaaa-mm-dd», que limitan la fecha de utilización de un gasto (RN-36). */
export type LimitesDeLaFecha = { hoy: string; entrega: string; vencimiento: string | null };

/**
 * RN-36: la fecha de utilización no es futura, ni anterior a la entrega de la tarjeta, ni posterior
 * a su vencimiento. Devuelve el problema para mostrar, o null. Compara días «aaaa-mm-dd», que se
 * ordenan como texto.
 */
export function problemaDeLaFechaDeUtilizacion(
  fecha: string,
  { hoy, entrega, vencimiento }: LimitesDeLaFecha,
): string | null {
  const dia = (texto: string) => formatearFechaCalendario(aFechaSinHora(texto));
  if (fecha > hoy) return 'La fecha de utilización no puede ser futura.';
  if (fecha < entrega) {
    return `La fecha de utilización no puede ser anterior a la entrega de la tarjeta, el ${dia(entrega)}.`;
  }
  if (vencimiento && fecha > vencimiento) {
    return `La fecha de utilización no puede ser posterior al vencimiento de la tarjeta, el ${dia(vencimiento)}.`;
  }
  return null;
}

/** El último día que admite la fecha de utilización: hoy, o el vencimiento si fue antes (RN-36). */
export function ultimoDiaDeUtilizacion({ hoy, vencimiento }: LimitesDeLaFecha): string {
  return vencimiento && vencimiento < hoy ? vencimiento : hoy;
}

/** «1 gasto», «3 gastos». */
export function cantidadDeGastos(cantidad: number): string {
  return cantidad === 1 ? '1 gasto' : `${formatearEntero(cantidad)} gastos`;
}

/** Respaldos de un gasto, en palabras: «Sin respaldos», «1 respaldo», «3 respaldos» (E.4). */
export function cantidadDeRespaldos(cantidad: number): string {
  if (cantidad === 0) return 'Sin respaldos';
  return cantidad === 1 ? '1 respaldo' : `${formatearEntero(cantidad)} respaldos`;
}

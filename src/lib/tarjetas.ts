import { z } from 'zod';

import { motivoEscrito } from './estados-de-tarjeta';
import { leerDia } from './fechas';

/**
 * Registro de tarjetas (C.1, C.3 a C.7; docs/05-reglas-de-negocio.md, sección 1.3). Esquemas que
 * comparten el formulario y la acción, y que vuelven a validar lo que ya validaron: la acción recibe
 * los datos leídos por el formulario. Los largos y formatos son supuestos de T2.1
 * (docs/04-modelo-de-datos.md, «Tarjeta»).
 */

/** Monto más alto que se acepta: los montos son enteros en pesos y caben en la base. */
export const MONTO_MAXIMO = 999_999_999;

/**
 * Identificador normalizado (RN-14): sin espacios y en mayúsculas. Así «gc 0001» y «GC0001» son el
 * mismo identificador. El número de un origen de adquisición se normaliza igual.
 */
export function normalizarIdentificador(texto: string): string {
  return texto.replace(/\s+/g, '').toUpperCase();
}

export const FORMATO_DE_IDENTIFICADOR = /^[A-Z0-9][A-Z0-9./-]{2,49}$/;

/** Número de serie o código del emisor (C.7). Nunca la clave ni el código de canje. */
export const identificadorDeTarjeta = z
  .string('Ingrese el identificador de la tarjeta.')
  .transform(normalizarIdentificador)
  .pipe(
    z
      .string()
      // Vacío, solo pide el identificador: no sigue con el formato.
      .min(1, { error: 'Ingrese el identificador de la tarjeta.', abort: true })
      .regex(
        FORMATO_DE_IDENTIFICADOR,
        'Use de 3 a 50 letras sin tilde, números, puntos, guiones o barras.',
      ),
  );

/** Lee un monto escrito en pesos: «50000», «50.000» o «$50.000». Null si no es un entero así. */
export function leerMonto(texto: string): number | null {
  const limpio = texto.trim().replace(/^\$\s*/, '');
  if (!/^(\d{1,3}(\.\d{3})+|\d+)$/.test(limpio)) return null;
  return Number(limpio.replace(/\./g, ''));
}

/** Un monto llega como texto desde el formulario, o ya leído como número. */
function leerMontoEscrito(valor: unknown): unknown {
  if (typeof valor !== 'string') return valor;
  if (valor.trim() === '') return undefined;
  return leerMonto(valor) ?? Number.NaN;
}

/** Monto obligatorio en pesos: entero y mayor que cero (C.5, RN-16). */
export function montoEnPesos(mensajeSiFalta: string) {
  return z.preprocess(
    leerMontoEscrito,
    z
      .number({
        error: (problema) =>
          problema.input === undefined
            ? mensajeSiFalta
            : 'Escriba el monto en pesos, sin decimales: por ejemplo 50000 o 50.000.',
      })
      .int('Escriba el monto en pesos, sin decimales.')
      .positive('El monto debe ser mayor que cero.')
      .max(MONTO_MAXIMO, 'El monto puede ser de hasta $999.999.999.'),
  );
}

/** Monto opcional en pesos: vacío es null. */
export const montoOpcional = z.preprocess(
  (valor) => (valor === null ? undefined : leerMontoEscrito(valor)),
  z
    .number('Escriba el monto en pesos, sin decimales: por ejemplo 50000 o 50.000.')
    .int('Escriba el monto en pesos, sin decimales.')
    .positive('El monto debe ser mayor que cero.')
    .max(MONTO_MAXIMO, 'El monto puede ser de hasta $999.999.999.')
    .optional()
    .transform((monto) => monto ?? null),
);

/** Fecha obligatoria de un campo de fecha: «aaaa-mm-dd». */
export function dia(mensajeSiFalta: string) {
  return z
    .string(mensajeSiFalta)
    .trim()
    .min(1, { error: mensajeSiFalta, abort: true })
    .refine((texto) => leerDia(texto) !== null, 'Ingrese una fecha válida.');
}

/** Fecha opcional de un campo de fecha: «aaaa-mm-dd» o vacía. */
export const diaOpcional = z
  .string()
  .trim()
  .refine((texto) => texto === '' || leerDia(texto) !== null, 'Ingrese una fecha válida.');

/** Día «aaaa-mm-dd» como lo guarda una columna de fecha sin hora: medianoche UTC. */
export function aFechaSinHora(texto: string): Date {
  const leido = leerDia(texto);
  if (!leido) throw new Error(`Fecha inválida: ${texto}`);
  return new Date(Date.UTC(leido.anio, leido.mes - 1, leido.dia));
}

/** Lo inverso: el día de una columna de fecha sin hora, como «aaaa-mm-dd» para un campo de fecha. */
export function aTextoDeDia(fecha: Date): string {
  return fecha.toISOString().slice(0, 10);
}

/**
 * Datos del registro de una tarjeta (C.1, C.3 a C.7). Los comparten el registro individual y
 * «Editar» (C.5), que no cambia la unidad que la custodia: esa cambia con el traspaso (T3.1).
 */
const datosDelRegistro = {
  identificador: identificadorDeTarjeta,
  proveedorId: z.uuid('Elija el proveedor.'),
  origenId: z.uuid('Elija el origen de la adquisición.'),
  montoInicial: montoEnPesos('Ingrese el monto asignado.'),
  imputacionId: z.uuid('Elija la imputación presupuestaria.'),
  cuentaContableId: z.uuid('Elija la cuenta contable.'),
  fechaAdquisicion: dia('Ingrese la fecha de adquisición.'),
  fechaVencimiento: diaOpcional,
};

/** La fecha de vencimiento, si la hay, no es anterior a la de adquisición. */
function fechasEnOrden(datos: { fechaAdquisicion: string; fechaVencimiento: string }): boolean {
  return datos.fechaVencimiento === '' || datos.fechaVencimiento >= datos.fechaAdquisicion;
}

const FECHAS_FUERA_DE_ORDEN = {
  path: ['fechaVencimiento'],
  message: 'La fecha de vencimiento no puede ser anterior a la de adquisición.',
};

const tarjetaId = z.uuid('Falta la tarjeta.');

const version = z.number().int().min(0);

/** Registro individual de una tarjeta (C.1). */
export const esquemaDeTarjetaNueva = z
  .object({
    ...datosDelRegistro,
    unidadCustodiaId: z.uuid('Elija la unidad que custodia la tarjeta.'),
  })
  .refine(fechasEnOrden, FECHAS_FUERA_DE_ORDEN);

export type TarjetaNueva = z.output<typeof esquemaDeTarjetaNueva>;

/**
 * Estados en que se editan los datos del registro (C.5, supuesto de T2.4): los de una tarjeta que
 * todavía no se usa. Además, nunca debe haber sido asignada.
 */
export const ESTADOS_QUE_SE_EDITAN: readonly string[] = ['DISPONIBLE', 'BLOQUEADA'];

/**
 * Estados en que el monto ya no se ajusta (supuesto de T2.4): los finales, y los de una tarjeta
 * reemplazada por otra o con su saldo devuelto.
 */
export const ESTADOS_SIN_AJUSTE_DE_MONTO: readonly string[] = [
  'ANULADA',
  'CERRADA',
  'REEMITIDA',
  'REINTEGRADA',
];

/** Por qué no se editan los datos de una tarjeta que ya fue asignada (C.5, RN-16). */
export const TARJETA_YA_ASIGNADA =
  'La tarjeta ya fue asignada: sus datos no se editan. Su monto cambia con «Ajustar monto».';

/**
 * Por qué no se editan los datos del registro de una tarjeta (C.5), o null si se editan. Si fue
 * asignada y su monto todavía se ajusta, indica «Ajustar monto».
 */
export function impedimentoParaEditar(tarjeta: {
  estado: string;
  etiquetaDelEstado: string;
  fueAsignada: boolean;
}): string | null {
  if (tarjeta.fueAsignada && !ESTADOS_SIN_AJUSTE_DE_MONTO.includes(tarjeta.estado)) {
    return TARJETA_YA_ASIGNADA;
  }
  if (!ESTADOS_QUE_SE_EDITAN.includes(tarjeta.estado)) {
    return `Una tarjeta «${tarjeta.etiquetaDelEstado}» no se edita.`;
  }
  return null;
}

/** Los datos que muestra el formulario de «Editar»: los del registro, sin la unidad. */
export const esquemaDeDatosDeTarjeta = z
  .object(datosDelRegistro)
  .refine(fechasEnOrden, FECHAS_FUERA_DE_ORDEN);

/** «Editar» (C.5): los datos del registro de una tarjeta que nunca fue asignada. */
export const esquemaDeEdicionDeTarjeta = z
  .object({ tarjetaId, version, ...datosDelRegistro })
  .refine(fechasEnOrden, FECHAS_FUERA_DE_ORDEN);

export type EdicionDeTarjeta = z.output<typeof esquemaDeEdicionDeTarjeta>;

/** «Ajustar monto» (C.5, RN-16): después de la primera asignación, con motivo escrito. */
export const esquemaDeAjusteDeMonto = z.object({
  tarjetaId,
  version,
  montoNuevo: montoEnPesos('Ingrese el monto nuevo.'),
  detalle: motivoEscrito,
});

export type AjusteDeMonto = z.output<typeof esquemaDeAjusteDeMonto>;

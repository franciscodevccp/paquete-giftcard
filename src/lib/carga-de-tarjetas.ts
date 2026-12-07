import { z } from 'zod';

import {
  NOMBRES_DE_TIPO_DE_ORIGEN,
  TIPOS_DE_ORIGEN,
  type TipoDeOrigen,
} from './catalogos-de-adquisicion';
import { detalleDelMotivo } from './estados-de-tarjeta';
import { leerDia } from './fechas';
import { normalizarTexto } from './regiones';

/**
 * Carga masiva de tarjetas (C.2, L.5; docs/05-reglas-de-negocio.md, sección 1.4). Las columnas del
 * archivo, que comparten la plantilla, la pantalla y la revisión, y las reglas de lectura que no
 * necesitan la base de datos.
 */

export type ColumnaDeCargaDeTarjetas =
  | 'identificador'
  | 'rut_proveedor'
  | 'tipo_origen'
  | 'numero_origen'
  | 'monto'
  | 'codigo_imputacion'
  | 'codigo_cuenta'
  | 'fecha_adquisicion'
  | 'fecha_vencimiento'
  | 'codigo_unidad';

export type DefinicionDeColumna = {
  columna: ColumnaDeCargaDeTarjetas;
  /** Encabezado de la plantilla y nombre de la columna en los mensajes. */
  titulo: string;
  obligatoria: boolean;
  /** Qué lleva, para la pantalla y la hoja de instrucciones. */
  contenido: string;
  ejemplo: string;
  /** Otros encabezados que se aceptan, además del título. Se comparan sin tildes ni mayúsculas. */
  otrosEncabezados: readonly string[];
  /** Ancho en la plantilla, en caracteres. */
  ancho: number;
};

/** Columnas de RN-20, en el orden de la plantilla. */
export const COLUMNAS_DE_LA_CARGA_DE_TARJETAS: readonly DefinicionDeColumna[] = [
  {
    columna: 'identificador',
    titulo: 'Identificador',
    obligatoria: true,
    contenido:
      'Número de serie o código del emisor: de 3 a 50 letras sin tilde, números, puntos, guiones o barras. No se repite. Nunca la clave, el PIN ni el código de canje.',
    ejemplo: 'GC-LOTE-0001',
    otrosEncabezados: ['identificador de la tarjeta', 'numero de serie'],
    ancho: 20,
  },
  {
    columna: 'rut_proveedor',
    titulo: 'RUT del proveedor',
    obligatoria: true,
    contenido: 'RUT de un proveedor activo, con su dígito verificador.',
    ejemplo: '76.543.210-3',
    otrosEncabezados: ['rut proveedor', 'rut de proveedor'],
    ancho: 18,
  },
  {
    columna: 'tipo_origen',
    titulo: 'Tipo de origen',
    obligatoria: true,
    contenido: 'Orden de compra, Convenio o Proyecto.',
    ejemplo: 'Orden de compra',
    otrosEncabezados: ['tipo origen', 'tipo de origen de la adquisicion'],
    ancho: 18,
  },
  {
    columna: 'numero_origen',
    titulo: 'Número de origen',
    obligatoria: true,
    contenido: 'Número de una orden de compra, convenio o proyecto activo, del tipo indicado.',
    ejemplo: 'OC-DEMO-2026-01',
    otrosEncabezados: ['numero origen', 'numero de origen de la adquisicion'],
    ancho: 20,
  },
  {
    columna: 'monto',
    titulo: 'Monto',
    obligatoria: true,
    contenido: 'Monto asignado en pesos, sin decimales: 50000 o 50.000.',
    ejemplo: '50.000',
    otrosEncabezados: ['monto asignado'],
    ancho: 12,
  },
  {
    columna: 'codigo_imputacion',
    titulo: 'Código de imputación',
    obligatoria: true,
    contenido: 'Código de una imputación presupuestaria activa.',
    ejemplo: '24-01-008',
    otrosEncabezados: ['codigo imputacion', 'imputacion', 'imputacion presupuestaria'],
    ancho: 20,
  },
  {
    columna: 'codigo_cuenta',
    titulo: 'Código de cuenta contable',
    obligatoria: true,
    contenido: 'Código de una cuenta contable activa.',
    ejemplo: '5310201',
    otrosEncabezados: ['codigo cuenta contable', 'codigo de cuenta', 'cuenta contable'],
    ancho: 24,
  },
  {
    columna: 'fecha_adquisicion',
    titulo: 'Fecha de adquisición',
    obligatoria: true,
    contenido: 'dd-mm-aaaa. No puede ser posterior a hoy.',
    ejemplo: '02-11-2026',
    otrosEncabezados: ['fecha adquisicion'],
    ancho: 20,
  },
  {
    columna: 'fecha_vencimiento',
    titulo: 'Fecha de vencimiento',
    obligatoria: false,
    contenido: 'Opcional. dd-mm-aaaa. No puede ser anterior a hoy ni a la fecha de adquisición.',
    ejemplo: '31-12-2028',
    otrosEncabezados: ['fecha vencimiento', 'vencimiento'],
    ancho: 20,
  },
  {
    columna: 'codigo_unidad',
    titulo: 'Código de unidad',
    obligatoria: true,
    contenido: 'Código de la unidad que custodiará la tarjeta, activa y a su alcance.',
    ejemplo: 'R08',
    otrosEncabezados: [
      'codigo de la unidad',
      'codigo de la unidad que custodia',
      'codigo unidad',
      'unidad que custodia',
      'unidad',
    ],
    ancho: 16,
  },
];

/** Una fecha escrita por Excel: medianoche en UTC. */
const FECHA_DE_EXCEL = /^(\d{4}-\d{2}-\d{2})T00:00:00(?:\.000)?Z$/;
const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;
const FECHA_CHILENA = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/;

/**
 * Fecha de una celda como «aaaa-mm-dd», o null si no es una fecha válida. Acepta `dd-mm-aaaa`,
 * `dd/mm/aaaa`, `aaaa-mm-dd` y las fechas de Excel, que el lector entrega en UTC (supuesto de T2.3).
 */
export function leerFechaDelArchivo(texto: string): string | null {
  const limpio = texto.trim();
  const iso = FECHA_DE_EXCEL.exec(limpio)?.[1] ?? limpio;
  if (FECHA_ISO.test(iso)) return leerDia(iso) ? iso : null;
  const chilena = FECHA_CHILENA.exec(limpio);
  if (!chilena) return null;
  const [, dia = '', mes = '', anio = ''] = chilena;
  const fecha = `${anio}-${mes.padStart(2, '0')}-${dia.padStart(2, '0')}`;
  return leerDia(fecha) ? fecha : null;
}

/** Tipo de origen escrito con su nombre («Orden de compra») o su código, o null si no es ninguno. */
export function leerTipoDeOrigen(texto: string): TipoDeOrigen | null {
  const buscado = normalizarTexto(texto.trim()).replace(/_/g, ' ');
  return (
    TIPOS_DE_ORIGEN.find(
      (tipo) =>
        normalizarTexto(NOMBRES_DE_TIPO_DE_ORIGEN[tipo]) === buscado ||
        tipo.toLowerCase().replace(/_/g, ' ') === buscado,
    ) ?? null
  );
}

/**
 * Ruta de la unidad común más baja de un conjunto de unidades, por su ruta materializada:
 * `/nac/r08/rf-041/` y `/nac/r08/rf-042/` tienen en común `/nac/r08/`. Es la unidad que da el alcance
 * de un lote (supuesto de T2.3).
 */
export function rutaComun(rutas: readonly string[]): string {
  const partes = rutas.map((ruta) => ruta.split('/').filter(Boolean));
  const [primera = []] = partes;
  const comun: string[] = [];
  for (const [indice, segmento] of primera.entries()) {
    if (partes.some((otra) => otra[indice] !== segmento)) break;
    comun.push(segmento);
  }
  return comun.length === 0 ? '/' : `/${comun.join('/')}/`;
}

/** «Anular lote» (RN-24): motivo del catálogo «Motivos de anulación», como al anular una tarjeta. */
export const esquemaDeAnulacionDeLote = z.object({
  loteId: z.uuid('Elija el lote.'),
  version: z.number().int().min(0),
  motivoId: z.uuid('Elija el motivo de la anulación.'),
  detalle: detalleDelMotivo,
});
export type AnulacionDeLote = z.output<typeof esquemaDeAnulacionDeLote>;

/** Nombre visible de cada estado de un lote. */
export const ESTADOS_DE_LOTE = {
  CONFIRMADO: { etiqueta: 'Confirmado', tono: 'exito' },
  ANULADO: { etiqueta: 'Anulado', tono: 'neutro' },
} as const;

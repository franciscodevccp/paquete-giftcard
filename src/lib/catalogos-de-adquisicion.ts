import { z } from 'zod';

import { formatearRut, normalizarRut } from './rut';
import { diaOpcional, montoOpcional, normalizarIdentificador } from './tarjetas';

/**
 * Proveedores, orígenes de adquisición, imputaciones presupuestarias y cuentas contables (C.3, C.4,
 * C.6; docs/04-modelo-de-datos.md, sección 2). Esquemas que comparten los formularios y las
 * acciones, y las etiquetas con que se ofrecen al registrar una tarjeta. Los largos y formatos son
 * supuestos de T2.1.
 */

export const TIPOS_DE_ORIGEN = ['ORDEN_COMPRA', 'CONVENIO', 'PROYECTO'] as const;
export type TipoDeOrigen = (typeof TIPOS_DE_ORIGEN)[number];

export const NOMBRES_DE_TIPO_DE_ORIGEN: Record<TipoDeOrigen, string> = {
  ORDEN_COMPRA: 'Orden de compra',
  CONVENIO: 'Convenio',
  PROYECTO: 'Proyecto',
};

const id = z.uuid();
const version = z.number().int().min(0);

/** RUT con su dígito verificador comprobado. Se guarda sin puntos y con guion: «76123456-0». */
export const rutDeProveedor = z
  .string('Ingrese el RUT del proveedor.')
  .trim()
  .min(1, 'Ingrese el RUT del proveedor.')
  .transform((texto, contexto) => {
    const rut = normalizarRut(texto);
    if (!rut) {
      contexto.addIssue({
        code: 'custom',
        message: 'El RUT no es válido: revise el número y el dígito verificador.',
      });
      return z.NEVER;
    }
    return rut;
  });

const razonSocial = z
  .string('Ingrese la razón social.')
  .trim()
  .min(3, 'Ingrese una razón social de al menos 3 caracteres.')
  .max(150, 'La razón social puede tener hasta 150 caracteres.');

const nombreFantasia = z
  .string()
  .trim()
  .max(100, 'El nombre de fantasía puede tener hasta 100 caracteres.');

export const esquemaDeProveedorNuevo = z.object({
  rut: rutDeProveedor,
  razonSocial,
  nombreFantasia,
});
export type ProveedorNuevo = z.output<typeof esquemaDeProveedorNuevo>;

export const esquemaDeEdicionDeProveedor = esquemaDeProveedorNuevo.extend({ id, version });
export type EdicionDeProveedor = z.output<typeof esquemaDeEdicionDeProveedor>;

/** Número de una orden de compra, convenio o proyecto: lo usan el formulario y la carga masiva. */
export const numeroDeOrigen = z
  .string('Ingrese el número.')
  .transform(normalizarIdentificador)
  .pipe(
    z
      .string()
      .min(1, { error: 'Ingrese el número.', abort: true })
      .regex(
        /^[A-Z0-9][A-Z0-9./-]{0,39}$/,
        'Use hasta 40 letras sin tilde, números, puntos, guiones o barras.',
      ),
  );

export const esquemaDeOrigenNuevo = z.object({
  tipo: z.enum(TIPOS_DE_ORIGEN, 'Elija el tipo de origen.'),
  numero: numeroDeOrigen,
  descripcion: z.string().trim().max(300, 'La descripción puede tener hasta 300 caracteres.'),
  fecha: diaOpcional,
  /** Vacío si no se indica. */
  proveedorId: z.union([z.literal(''), z.uuid()], 'Elija el proveedor de la lista.'),
  montoTotal: montoOpcional,
});
export type OrigenNuevo = z.output<typeof esquemaDeOrigenNuevo>;

export const esquemaDeEdicionDeOrigen = esquemaDeOrigenNuevo.extend({ id, version });
export type EdicionDeOrigen = z.output<typeof esquemaDeEdicionDeOrigen>;

/** Código de una imputación o una cuenta contable: lo usa la carga masiva (RN-20). */
const codigo = z
  .string('Ingrese el código.')
  .trim()
  .toUpperCase()
  .min(1, { error: 'Ingrese el código.', abort: true })
  .regex(
    /^[A-Z0-9][A-Z0-9.-]{1,19}$/,
    'Use de 2 a 20 letras sin tilde, números, puntos o guiones, sin espacios.',
  );

/** Subtítulo, ítem o asignación del clasificador presupuestario: de 1 a 3 dígitos. */
function numeroDelClasificador(mensaje: string) {
  return z
    .string(mensaje)
    .trim()
    .regex(/^\d{1,3}$/, mensaje);
}

export const esquemaDeImputacionNueva = z.object({
  codigo,
  subtitulo: numeroDelClasificador('Ingrese el subtítulo: de 1 a 3 dígitos.'),
  item: numeroDelClasificador('Ingrese el ítem: de 1 a 3 dígitos.'),
  asignacion: numeroDelClasificador('Ingrese la asignación: de 1 a 3 dígitos.'),
  denominacion: z
    .string('Ingrese la denominación.')
    .trim()
    .min(3, 'Ingrese una denominación de al menos 3 caracteres.')
    .max(150, 'La denominación puede tener hasta 150 caracteres.'),
});
export type ImputacionNueva = z.output<typeof esquemaDeImputacionNueva>;

export const esquemaDeEdicionDeImputacion = esquemaDeImputacionNueva.extend({ id, version });
export type EdicionDeImputacion = z.output<typeof esquemaDeEdicionDeImputacion>;

export const esquemaDeCuentaNueva = z.object({
  codigo,
  nombre: z
    .string('Ingrese el nombre.')
    .trim()
    .min(3, 'Ingrese un nombre de al menos 3 caracteres.')
    .max(150, 'El nombre puede tener hasta 150 caracteres.'),
});
export type CuentaNueva = z.output<typeof esquemaDeCuentaNueva>;

export const esquemaDeEdicionDeCuenta = esquemaDeCuentaNueva.extend({ id, version });
export type EdicionDeCuenta = z.output<typeof esquemaDeEdicionDeCuenta>;

/** Desactivar o reactivar un valor de cualquiera de los cuatro catálogos. */
export const esquemaDeEstadoDeCatalogo = z.object({ id, version, activo: z.boolean() });
export type EstadoDeCatalogo = z.output<typeof esquemaDeEstadoDeCatalogo>;

/** Cómo se ofrece un proveedor: «Tarjetas del Sur SpA · 76.123.456-0». */
export function etiquetaDeProveedor(proveedor: {
  rut: string;
  razonSocial: string;
  nombreFantasia?: string | null;
}): string {
  return `${proveedor.nombreFantasia || proveedor.razonSocial} · ${formatearRut(proveedor.rut)}`;
}

/** Cómo se ofrece un origen: «Orden de compra 4512-118-SE26». */
export function etiquetaDeOrigen(origen: { tipo: TipoDeOrigen; numero: string }): string {
  return `${NOMBRES_DE_TIPO_DE_ORIGEN[origen.tipo]} ${origen.numero}`;
}

/** Cómo se ofrece una imputación: «22.01.001 · Alimentos y bebidas (22-01-001)». */
export function etiquetaDeImputacion(imputacion: {
  codigo: string;
  subtitulo: string;
  item: string;
  asignacion: string;
  denominacion: string;
}): string {
  const clasificador = `${imputacion.subtitulo}-${imputacion.item}-${imputacion.asignacion}`;
  return `${imputacion.codigo} · ${imputacion.denominacion} (${clasificador})`;
}

/** Cómo se ofrece una cuenta contable: «5310101 · Gastos en bienes de consumo». */
export function etiquetaDeCuenta(cuenta: { codigo: string; nombre: string }): string {
  return `${cuenta.codigo} · ${cuenta.nombre}`;
}

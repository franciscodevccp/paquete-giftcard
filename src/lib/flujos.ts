import { z } from 'zod';

import { formatearMonto } from './formato';
import { CODIGOS_DE_REGION, REGIONES } from './regiones';
import { montoOpcional } from './tarjetas';
import { NOMBRES_DE_TIPO, TIPOS_DE_UNIDAD, type TipoDeUnidad } from './unidades';

/**
 * Flujos de aprobación de las rendiciones (G.1, L.3, J.12; docs/05-reglas-de-negocio.md, sección
 * 4.1). Esquemas que comparten el formulario y las acciones, y la regla que elige el flujo de una
 * rendición (RN-50), que no necesita la base. Los largos y los rangos son supuestos de T5.1
 * (docs/04-modelo-de-datos.md, «FlujoAprobacion y NivelFlujo»).
 */

export const PRIORIDAD_MINIMA = 1;
export const PRIORIDAD_MAXIMA = 999;
/** RN-49: un flujo tiene dos o más niveles. */
export const MINIMO_DE_NIVELES = 2;
export const MAXIMO_DE_NIVELES = 10;
export const PLAZO_MAXIMO_DE_NIVEL = 60;
export const LARGO_MAXIMO_DE_NOMBRE_DE_FLUJO = 80;
export const LARGO_MAXIMO_DE_NOMBRE_DE_NIVEL = 80;

export const ALCANCES_DE_NIVEL = ['MISMA_UNIDAD', 'DIRECCION_REGIONAL', 'NACIONAL'] as const;
export type AlcanceDeNivel = (typeof ALCANCES_DE_NIVEL)[number];

export const NOMBRES_DE_ALCANCE: Record<AlcanceDeNivel, string> = {
  MISMA_UNIDAD: 'Misma unidad',
  DIRECCION_REGIONAL: 'Dirección Regional',
  NACIONAL: 'Nacional',
};

/** Quién resuelve un nivel según su alcance, respecto de la unidad de la rendición. */
export const DESCRIPCIONES_DE_ALCANCE: Record<AlcanceDeNivel, string> = {
  MISMA_UNIDAD: 'Quien tiene el rol en la unidad de la rendición.',
  DIRECCION_REGIONAL: 'Quien tiene el rol en la dirección regional de la unidad de la rendición.',
  NACIONAL: 'Quien tiene el rol con alcance nacional.',
};

const id = z.uuid();
const version = z.number().int().min(0);

/** Un campo de selección opcional llega vacío cuando se elige «Cualquiera». */
function vacioComoAusente(valor: unknown): unknown {
  return valor === '' || valor === null ? undefined : valor;
}

const nombreDeFlujo = z
  .string()
  .trim()
  .min(3, 'Ingrese un nombre de al menos 3 caracteres.')
  .max(
    LARGO_MAXIMO_DE_NOMBRE_DE_FLUJO,
    `El nombre puede tener hasta ${LARGO_MAXIMO_DE_NOMBRE_DE_FLUJO} caracteres.`,
  );

const RANGO_DE_PRIORIDAD = `La prioridad va de ${PRIORIDAD_MINIMA} a ${PRIORIDAD_MAXIMA}.`;

/** Llega como texto desde el formulario. */
const prioridad = z.coerce
  .number(`Ingrese la prioridad, un número de ${PRIORIDAD_MINIMA} a ${PRIORIDAD_MAXIMA}.`)
  .int('Ingrese la prioridad sin decimales.')
  .min(PRIORIDAD_MINIMA, RANGO_DE_PRIORIDAD)
  .max(PRIORIDAD_MAXIMA, RANGO_DE_PRIORIDAD);

const tipoUnidad = z.preprocess(
  vacioComoAusente,
  z
    .enum(TIPOS_DE_UNIDAD, 'Elija un tipo de unidad de la lista.')
    .optional()
    .transform((tipo) => tipo ?? null),
);

const regionCodigo = z.preprocess(
  vacioComoAusente,
  z
    .enum(CODIGOS_DE_REGION, 'Elija una región de la lista.')
    .optional()
    .transform((region) => region ?? null),
);

const RANGO_DE_PLAZO = `El plazo va de 1 a ${PLAZO_MAXIMO_DE_NIVEL} días hábiles.`;

export const esquemaDeNivel = z.object({
  nombre: z
    .string()
    .trim()
    .min(3, 'Ingrese un nombre de al menos 3 caracteres.')
    .max(
      LARGO_MAXIMO_DE_NOMBRE_DE_NIVEL,
      `El nombre puede tener hasta ${LARGO_MAXIMO_DE_NOMBRE_DE_NIVEL} caracteres.`,
    ),
  rolId: z.uuid('Elija el rol que resuelve el nivel.'),
  alcance: z.enum(ALCANCES_DE_NIVEL, 'Elija el alcance del nivel.'),
  /** Llega como texto desde el formulario. */
  plazoDiasHabiles: z.coerce
    .number(`Ingrese el plazo, un número de 1 a ${PLAZO_MAXIMO_DE_NIVEL} días hábiles.`)
    .int('Ingrese el plazo sin decimales.')
    .min(1, RANGO_DE_PLAZO)
    .max(PLAZO_MAXIMO_DE_NIVEL, RANGO_DE_PLAZO),
  requiereFirma: z.boolean(),
});

export type NivelDeFlujo = z.output<typeof esquemaDeNivel>;

const camposDelFlujo = {
  nombre: nombreDeFlujo,
  prioridad,
  tipoUnidad,
  regionCodigo,
  montoDesde: montoOpcional,
  montoHasta: montoOpcional,
  niveles: z
    .array(esquemaDeNivel)
    .min(MINIMO_DE_NIVELES, `Un flujo tiene al menos ${MINIMO_DE_NIVELES} niveles.`)
    .max(MAXIMO_DE_NIVELES, `Un flujo puede tener hasta ${MAXIMO_DE_NIVELES} niveles.`),
};

/** El rango de montos no se invierte: «Monto hasta» no es menor que «Monto desde». */
function revisarRangoDeMontos(
  datos: { montoDesde: number | null; montoHasta: number | null },
  contexto: z.RefinementCtx,
): void {
  if (
    datos.montoDesde !== null &&
    datos.montoHasta !== null &&
    datos.montoHasta < datos.montoDesde
  ) {
    contexto.addIssue({
      code: 'custom',
      path: ['montoHasta'],
      message: 'El monto hasta no puede ser menor que el monto desde.',
    });
  }
}

export const esquemaDeFlujoNuevo = z.object(camposDelFlujo).superRefine(revisarRangoDeMontos);
export type FlujoNuevo = z.output<typeof esquemaDeFlujoNuevo>;

export const esquemaDeEdicionDeFlujo = z
  .object({ id, version, ...camposDelFlujo })
  .superRefine(revisarRangoDeMontos);
export type EdicionDeFlujo = z.output<typeof esquemaDeEdicionDeFlujo>;

export const esquemaDeEstadoDeFlujo = z.object({ id, version, activo: z.boolean() });
export type CambioDeEstadoDeFlujo = z.output<typeof esquemaDeEstadoDeFlujo>;

/** Condiciones de un flujo (RN-50). Vacías todas, el flujo es general. */
export type CondicionesDeFlujo = {
  tipoUnidad: TipoDeUnidad | null;
  regionCodigo: string | null;
  montoDesde: number | null;
  montoHasta: number | null;
};

/**
 * Lo que miran las condiciones al enviar una rendición: el tipo y la región de su unidad, que es la
 * del responsable que rinde (docs/03, «Reglas de alcance»), y su total declarado.
 */
export type RendicionPorEnviar = {
  tipoUnidad: TipoDeUnidad;
  regionCodigo: string | null;
  totalDeclarado: number;
};

export type FlujoParaElegir = CondicionesDeFlujo & {
  id: string;
  activo: boolean;
  prioridad: number;
};

/** Un flujo sin condiciones vale para toda rendición. RN-50 exige siempre uno activo. */
export function esFlujoGeneral(condiciones: CondicionesDeFlujo): boolean {
  return (
    condiciones.tipoUnidad === null &&
    condiciones.regionCodigo === null &&
    condiciones.montoDesde === null &&
    condiciones.montoHasta === null
  );
}

/** La rendición cumple todas las condiciones del flujo. El rango de montos incluye sus extremos. */
export function cumpleCondiciones(
  condiciones: CondicionesDeFlujo,
  rendicion: RendicionPorEnviar,
): boolean {
  return (
    (condiciones.tipoUnidad === null || condiciones.tipoUnidad === rendicion.tipoUnidad) &&
    (condiciones.regionCodigo === null || condiciones.regionCodigo === rendicion.regionCodigo) &&
    (condiciones.montoDesde === null || rendicion.totalDeclarado >= condiciones.montoDesde) &&
    (condiciones.montoHasta === null || rendicion.totalDeclarado <= condiciones.montoHasta)
  );
}

/**
 * RN-50: el flujo activo de mayor prioridad cuyas condiciones cumple la rendición, o null si ninguno.
 * La base no deja dos flujos activos con la misma prioridad; si llegaran a empatar, decide el
 * identificador, para que la elección no dependa del orden en que se leyeron.
 */
export function elegirFlujo<F extends FlujoParaElegir>(
  flujos: readonly F[],
  rendicion: RendicionPorEnviar,
): F | null {
  let elegido: F | null = null;
  for (const flujo of flujos) {
    if (!flujo.activo || !cumpleCondiciones(flujo, rendicion)) continue;
    if (
      !elegido ||
      flujo.prioridad > elegido.prioridad ||
      (flujo.prioridad === elegido.prioridad && flujo.id < elegido.id)
    ) {
      elegido = flujo;
    }
  }
  return elegido;
}

/**
 * Flujos activos que nunca se aplican: un flujo general activo, de mayor prioridad, los alcanza
 * antes con toda rendición. Por cada uno, el nombre de ese flujo general.
 */
export function flujosQueNoSeAplican<F extends FlujoParaElegir & { nombre: string }>(
  flujos: readonly F[],
): Map<string, string> {
  const generales = flujos
    .filter((flujo) => flujo.activo && esFlujoGeneral(flujo))
    .sort((a, b) => b.prioridad - a.prioridad);
  const resultado = new Map<string, string>();
  for (const flujo of flujos) {
    if (!flujo.activo) continue;
    const antes = generales.find(
      (general) => general.id !== flujo.id && general.prioridad > flujo.prioridad,
    );
    if (antes) resultado.set(flujo.id, antes.nombre);
  }
  return resultado;
}

/** «Región del Biobío», «Región de Ñuble», «Región Metropolitana de Santiago». */
export function regionEnPalabras(codigo: string): string {
  const region = REGIONES.find((candidata) => candidata.codigo === codigo);
  if (!region) return `Región ${codigo}`;
  if (region.codigo === '13') return `Región ${region.nombre}`;
  return `Región ${'del' in region ? 'del' : 'de'} ${region.nombre}`;
}

/** «Monto desde $500.000», «Monto hasta $100.000» o «Monto de $100.000 a $500.000». */
export function describirRangoDeMontos(desde: number | null, hasta: number | null): string | null {
  if (desde !== null && hasta !== null) {
    return `Monto de ${formatearMonto(desde)} a ${formatearMonto(hasta)}`;
  }
  if (desde !== null) return `Monto desde ${formatearMonto(desde)}`;
  if (hasta !== null) return `Monto hasta ${formatearMonto(hasta)}`;
  return null;
}

export const SIN_CONDICIONES = 'Sin condiciones: flujo general';

/** Las condiciones en palabras, una por elemento, o «Sin condiciones: flujo general». */
export function describirCondiciones(condiciones: CondicionesDeFlujo): string[] {
  const partes: string[] = [];
  if (condiciones.tipoUnidad) partes.push(NOMBRES_DE_TIPO[condiciones.tipoUnidad]);
  if (condiciones.regionCodigo) partes.push(regionEnPalabras(condiciones.regionCodigo));
  const montos = describirRangoDeMontos(condiciones.montoDesde, condiciones.montoHasta);
  if (montos) partes.push(montos);
  return partes.length > 0 ? partes : [SIN_CONDICIONES];
}

/** «5 días hábiles», «1 día hábil». */
export function plazoEnPalabras(dias: number): string {
  return dias === 1 ? '1 día hábil' : `${dias} días hábiles`;
}

/**
 * Un nivel en palabras, como queda en la bitácora: «1. Revisión regional: Revisor · Dirección
 * Regional · 5 días hábiles · sin firma».
 */
export function describirNivel(nivel: {
  orden: number;
  nombre: string;
  rol: string;
  alcance: AlcanceDeNivel;
  plazoDiasHabiles: number;
  requiereFirma: boolean;
}): string {
  return [
    `${nivel.orden}. ${nivel.nombre}: ${nivel.rol}`,
    NOMBRES_DE_ALCANCE[nivel.alcance],
    plazoEnPalabras(nivel.plazoDiasHabiles),
    nivel.requiereFirma ? 'con firma' : 'sin firma',
  ].join(' · ');
}

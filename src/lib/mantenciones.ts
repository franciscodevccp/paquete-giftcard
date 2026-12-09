import { z } from 'zod';

import type { TonoDeEstado } from '@/lib/estados';

/**
 * Avisos de mantención y disponibilidad (K.14 a K.17; RN-122 y RN-123; docs/05-reglas-de-negocio.md,
 * sección 9, supuestos de T10.3). Lo comparten el servidor y las pantallas.
 */

/** Anticipación mínima de un aviso (RN-122, K.16). */
export const HORAS_DE_ANTICIPACION = 48;

/** Duración máxima de una mantención (supuesto de T10.3): una más larga se avisa por partes. */
export const HORAS_MAXIMAS_DE_MANTENCION = 72;

/** Hasta cuánto antes se puede avisar una mantención (supuesto de T10.3). */
export const DIAS_MAXIMOS_DE_ANTICIPACION = 365;

/** Avisos vigentes que muestra la franja; si hay más, la franja lo dice (RN-123). */
export const AVISOS_EN_LA_FRANJA = 3;

/** Primer año con informe posible: el que admite la base. */
export const PRIMER_ANIO_DE_INFORME = 2000;

/**
 * El estado de un aviso no se guarda: sale de sus fechas. Programada hasta su inicio, en curso hasta
 * su fin o hasta que soporte la finaliza, y cancelada si soporte la canceló antes de empezar.
 */
export const ESTADOS_DE_AVISO = {
  PROGRAMADO: { etiqueta: 'Programada', tono: 'informacion' },
  EN_CURSO: { etiqueta: 'En curso', tono: 'advertencia' },
  FINALIZADO: { etiqueta: 'Finalizada', tono: 'exito' },
  CANCELADO: { etiqueta: 'Cancelada', tono: 'neutro' },
} as const satisfies Record<string, { etiqueta: string; tono: TonoDeEstado }>;

export type EstadoDeAviso = keyof typeof ESTADOS_DE_AVISO;

export type FechasDelAviso = {
  inicio: Date;
  fin: Date;
  finalizadaEn: Date | null;
  canceladoEn: Date | null;
};

export function estadoDelAviso(aviso: FechasDelAviso, ahora: Date): EstadoDeAviso {
  if (aviso.canceladoEn) return 'CANCELADO';
  if (aviso.finalizadaEn || ahora >= aviso.fin) return 'FINALIZADO';
  if (ahora >= aviso.inicio) return 'EN_CURSO';
  return 'PROGRAMADO';
}

/** Fin real de la mantención: cuando soporte la finalizó, o el fin avisado. */
export function finRealDelAviso(aviso: FechasDelAviso): Date {
  return aviso.finalizadaEn ?? aviso.fin;
}

/** ¿Se publica con menos de 48 horas de anticipación? (RN-122) */
export function quedaFueraDePlazo(inicio: Date, publicadoEn: Date): boolean {
  return inicio.getTime() < publicadoEn.getTime() + HORAS_DE_ANTICIPACION * 60 * 60 * 1000;
}

/** Por qué el aviso pide justificación (K.16, K.17). */
export function mensajeDeJustificacion(fueraDePlazo: boolean, enHorarioLaboral: boolean): string {
  if (fueraDePlazo && enHorarioLaboral) {
    return 'Explique por qué la mantención se avisa con menos de 48 horas de anticipación y se hace en horario laboral.';
  }
  if (fueraDePlazo) {
    return 'Explique por qué la mantención se avisa con menos de 48 horas de anticipación.';
  }
  return 'Explique por qué la mantención se hace en horario laboral.';
}

/** Fecha y hora de un campo `datetime-local`, en hora de Chile: «2026-12-12T22:00». */
const FECHA_Y_HORA = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/;

const id = z.uuid('Falta el aviso.');
const version = z.number().int().nonnegative();

function capitalizar(nombre: string): string {
  return nombre.charAt(0).toUpperCase() + nombre.slice(1);
}

function texto(nombre: string, minimo: number, maximo: number) {
  return z
    .string({ error: `Escriba ${nombre}.` })
    .trim()
    .min(1, `Escriba ${nombre}.`)
    .min(minimo, `${capitalizar(nombre)} debe tener al menos ${minimo} caracteres.`)
    .max(maximo, `${capitalizar(nombre)} puede tener hasta ${maximo} caracteres.`);
}

/** Un texto que puede quedar vacío: vacío es «sin texto». */
function textoOpcional(nombre: string, minimo: number, maximo: number) {
  return z
    .string()
    .trim()
    .transform((valor) => (valor === '' ? undefined : valor))
    .pipe(
      z
        .string()
        .min(minimo, `${capitalizar(nombre)} debe tener al menos ${minimo} caracteres.`)
        .max(maximo, `${capitalizar(nombre)} puede tener hasta ${maximo} caracteres.`)
        .optional(),
    )
    .optional();
}

function fechaYHora(nombre: string) {
  return z
    .string({ error: `Indique ${nombre}.` })
    .trim()
    .min(1, `Indique ${nombre}.`)
    .regex(FECHA_Y_HORA, `Indique ${nombre} con fecha y hora.`);
}

/** «Publicar aviso» (K.16, K.17, RN-122). */
export const esquemaDeAviso = z
  .object({
    titulo: texto('el título', 5, 150),
    mensaje: texto('el mensaje', 10, 500),
    inicio: fechaYHora('el inicio'),
    fin: fechaYHora('el fin'),
    autorizadaPor: textoOpcional('la autorización', 5, 300),
    justificacion: textoOpcional('la justificación', 10, 500),
  })
  .refine((aviso) => aviso.fin > aviso.inicio, {
    path: ['fin'],
    message: 'El fin debe ser posterior al inicio.',
  });

export type EntradaDeAviso = z.output<typeof esquemaDeAviso>;

/** «Registrar autorización»: quién autorizó la mantención en el Servicio, y cómo. */
export const esquemaDeAutorizacion = z.object({
  id,
  version,
  autorizadaPor: texto('la autorización', 5, 300),
});

export type EntradaDeAutorizacion = z.output<typeof esquemaDeAutorizacion>;

/** «Cancelar aviso», con su motivo. */
export const esquemaDeCancelacion = z.object({
  id,
  version,
  motivo: texto('el motivo', 10, 500),
});

export type EntradaDeCancelacion = z.output<typeof esquemaDeCancelacion>;

/** «Finalizar mantención», cuando termina antes del fin avisado. */
export const esquemaDeFinalizacion = z.object({ id, version });

export type EntradaDeFinalizacion = z.output<typeof esquemaDeFinalizacion>;

/** «Generar informe» de un mes que ya terminó: «aaaa-mm». */
export const esquemaDeInforme = z.object({
  mes: z
    .string({ error: 'Indique el mes.' })
    .trim()
    .min(1, 'Indique el mes.')
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Indique el mes con año y mes, por ejemplo 2026-11.'),
});

export type EntradaDeInforme = z.output<typeof esquemaDeInforme>;

/** Descarga de un informe de disponibilidad. */
export const esquemaDeDescargaDeInforme = z.object({ id: z.uuid('Falta el informe.') });

const NOMBRES_DE_MES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const;

/** «Noviembre de 2026». */
export function nombreDelMes({ anio, mes }: { anio: number; mes: number }): string {
  const nombre = NOMBRES_DE_MES[mes - 1] ?? String(mes);
  return `${capitalizar(nombre)} de ${anio}`;
}

/** «2026-11». */
export function claveDelMes({ anio, mes }: { anio: number; mes: number }): string {
  return `${anio}-${String(mes).padStart(2, '0')}`;
}

/** «99,73 %» a partir de centésimas de punto, o «Sin medición». */
export function formatearDisponibilidad(centesimas: number | null): string {
  if (centesimas === null) return 'Sin medición';
  const enteros = Math.floor(centesimas / 100);
  const decimales = String(centesimas % 100).padStart(2, '0');
  return `${enteros},${decimales} %`;
}

/** «1 h 30 min», «45 min» o «0 min». */
export function formatearMinutos(minutos: number): string {
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  if (horas === 0) return `${resto} min`;
  return resto === 0 ? `${horas} h` : `${horas} h ${resto} min`;
}

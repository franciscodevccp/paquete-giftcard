import { esTipoDeArchivo, TIPOS_DE_ARCHIVO } from './documentos';
import type { TonoDeEstado } from './estados';

/**
 * Repositorio de documentos (T8.1: I.5, I.6): las etiquetas del estado de un documento, su formato y
 * el de su tamaño, que comparten el listado `/documentos` y las pestañas «Documentos».
 */

/** Estado de un documento (RN-101), con los códigos del `enum` `EstadoDocumento` de la base. */
export const ESTADOS_DE_DOCUMENTO = {
  VIGENTE: { etiqueta: 'Vigente', tono: 'exito' },
  REEMPLAZADO: { etiqueta: 'Reemplazado', tono: 'neutro' },
  ANULADO: { etiqueta: 'Anulado', tono: 'peligro' },
} as const satisfies Record<string, { etiqueta: string; tono: TonoDeEstado }>;

/** Archivos originales de una carga masiva (T2.3): se descargan, sin vista previa en la página. */
const FORMATOS_DE_CARGA: Readonly<Record<string, string>> = {
  'text/csv': 'CSV',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel',
};

/** Cómo se muestra un documento en la página: una imagen, un PDF o, si no se puede, ninguna. */
export type VistaDeDocumento = 'IMAGEN' | 'PDF' | null;

/**
 * El formato de un documento según el tipo de contenido que comprobó la plataforma, y su vista
 * previa: las imágenes y los PDF se muestran en la página; un archivo de carga, solo se descarga.
 */
export function formatoDeDocumento(mime: string): { formato: string; vista: VistaDeDocumento } {
  if (esTipoDeArchivo(mime)) {
    const tipo = TIPOS_DE_ARCHIVO[mime];
    return { formato: tipo.nombre, vista: tipo.imagen ? 'IMAGEN' : 'PDF' };
  }
  return { formato: FORMATOS_DE_CARGA[mime] ?? 'Otro', vista: null };
}

const KB = 1024;
const MB = 1024 * KB;
const conUnDecimal = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 });

/** Tamaño de un archivo: «850 B», «12,3 KB», «4,2 MB». */
export function formatearTamanoDeArchivo(bytes: number): string {
  if (bytes < KB) return `${bytes} B`;
  if (bytes < MB) return `${conUnDecimal.format(bytes / KB)} KB`;
  return `${conUnDecimal.format(bytes / MB)} MB`;
}

/** Los primeros caracteres de una huella SHA-256, para una tabla: la completa va en la vista previa. */
export function huellaAbreviada(sha256: string): string {
  return `${sha256.slice(0, 12)}…`;
}

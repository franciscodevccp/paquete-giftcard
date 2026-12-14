import { z } from 'zod';

import { motivoEscrito } from './estados-de-tarjeta';

/**
 * Documentos que genera la plataforma (O.4, D.5; docs/05-reglas-de-negocio.md, sección 7): sus
 * plantillas, su contenido y su código de verificación. Lo usan el servidor, que los genera y los
 * verifica, y la pantalla de verificación.
 */

export const INSTITUCION =
  'Servicio Nacional de Protección Especializada a la Niñez y Adolescencia';
export const PLATAFORMA = 'Plataforma de gestión de tarjetas Gift Card';

/** Las plantillas, con los códigos del `enum` `PlantillaDocumento` de la base. */
export const PLANTILLAS_DE_DOCUMENTO = {
  COMPROBANTE_ASIGNACION: {
    titulo: 'Comprobante de asignación',
    archivo: 'comprobante-de-asignacion',
    tipoDocumental: 'COMPROBANTE',
  },
  ACTA_ENTREGA: { titulo: 'Acta de entrega', archivo: 'acta-de-entrega', tipoDocumental: 'ACTA' },
  COMPROBANTE_TRASPASO: {
    titulo: 'Comprobante de traspaso de custodia',
    archivo: 'comprobante-de-traspaso',
    tipoDocumental: 'COMPROBANTE',
  },
} as const satisfies Record<
  string,
  { titulo: string; archivo: string; tipoDocumental: 'COMPROBANTE' | 'ACTA' }
>;

export type PlantillaDeDocumento = keyof typeof PLANTILLAS_DE_DOCUMENTO;

/** Nombre del archivo que se descarga: `comprobante-de-asignacion-ASG-2026-000001.pdf`. */
export function nombreDelDocumento(plantilla: PlantillaDeDocumento, folio: string): string {
  return `${PLANTILLAS_DE_DOCUMENTO[plantilla].archivo}-${folio}.pdf`;
}

// Contenido: los textos del documento tal como se imprimen. Se guarda con él, y su huella es la
// «huella del contenido» que lleva el PDF. Todos sus valores son texto, salvo las marcas.

export type DatoDelDocumento = { etiqueta: string; valor: string };
export type SeccionDelDocumento = { titulo: string; datos: DatoDelDocumento[] };
export type ColumnaDelDocumento = {
  titulo: string;
  /** Montos y cantidades, a la derecha. */
  derecha: boolean;
  /** La columna que toma el ancho que sobra, como el identificador de la tarjeta. */
  expandir: boolean;
};
export type TablaDelDocumento = {
  titulo: string;
  columnas: ColumnaDelDocumento[];
  filas: string[][];
  /** Fila del total, o null si la tabla no lo lleva. */
  total: string[] | null;
};
/** Espacio para la firma de una persona: su papel («Entrega», «Recibe») y su nombre. */
export type FirmaDelDocumento = { rol: string; nombre: string };

export type ContenidoDeDocumento = {
  /** Versión de esta estructura, por si una plantilla cambia. */
  formato: 1;
  plantilla: PlantillaDeDocumento;
  titulo: string;
  institucion: string;
  plataforma: string;
  /** Folio del registro: `ASG-2026-000001`, `TRA-2026-000001`. */
  folio: string;
  codigo: string;
  /** Dirección que abre el QR: la verificación en la plataforma, con el código. */
  urlDeVerificacion: string;
  /** Fecha y hora de emisión, en ISO 8601 (UTC). */
  emitidoEn: string;
  /** Quién registró el hecho: el usuario emisor. */
  emisor: string;
  /** Documento del ambiente de demostración, con datos ficticios. */
  demo: boolean;
  secciones: SeccionDelDocumento[];
  tabla: TablaDelDocumento;
  nota: string | null;
  firmas: FirmaDelDocumento[];
};

// Código de verificación: 12 caracteres del alfabeto base 32 de Crockford, en tres grupos.

export const ALFABETO_DEL_CODIGO = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const LARGO_DEL_CODIGO = 12;

/** La O se lee como cero, y la I y la L como uno, como en el alfabeto de Crockford. */
const EQUIVALENCIAS: Readonly<Record<string, string>> = { O: '0', I: '1', L: '1' };

/** `7KQ2M9XD4TRA` → `7KQ2-M9XD-4TRA`. */
export function formatearCodigoDeVerificacion(caracteres: string): string {
  return `${caracteres.slice(0, 4)}-${caracteres.slice(4, 8)}-${caracteres.slice(8, 12)}`;
}

/**
 * El código escrito por una persona, o la dirección completa del QR, como lo guarda la base
 * (`7KQ2-M9XD-4TRA`), o null si no es un código. Ignora espacios, guiones y mayúsculas.
 */
export function normalizarCodigoDeVerificacion(texto: string): string | null {
  const enLaDireccion = /[?&]codigo=([^&#\s]*)/i.exec(texto)?.[1];
  let escrito = texto;
  if (enLaDireccion !== undefined) {
    try {
      escrito = decodeURIComponent(enLaDireccion);
    } catch {
      return null;
    }
  }
  const caracteres = escrito
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/[OIL]/g, (letra) => EQUIVALENCIAS[letra] ?? letra);
  if (caracteres.length !== LARGO_DEL_CODIGO) return null;
  if ([...caracteres].some((caracter) => !ALFABETO_DEL_CODIGO.includes(caracter))) return null;
  return formatearCodigoDeVerificacion(caracteres);
}

/** «Verificar» de `/documentos/verificar` (O.4): el código, o la dirección del QR. */
export const esquemaDeVerificacion = z.object({
  codigo: z
    .string()
    .trim()
    .min(1, { error: 'Escriba el código de verificación.', abort: true })
    .max(300, { error: 'El código tiene 12 letras y números, como 7KQ2-M9XD-4TRA.', abort: true })
    .refine(
      (texto) => normalizarCodigoDeVerificacion(texto) !== null,
      'El código tiene 12 letras y números, como 7KQ2-M9XD-4TRA.',
    ),
});

export type VerificacionDeDocumento = z.output<typeof esquemaDeVerificacion>;

/** Descarga de un documento (RN-103). */
export const esquemaDeDescarga = z.object({ id: z.uuid('Falta el documento.') });

// Documentos que se cargan (T4.1; docs/05-reglas-de-negocio.md, sección 7; docs/08-seguridad.md,
// sección 5).

/** Tipos de archivo que se aceptan, según su contenido (RN-97, RN-98). */
export const TIPOS_DE_ARCHIVO = {
  'image/jpeg': { nombre: 'JPEG', extension: '.jpg', extensiones: ['.jpg', '.jpeg'], imagen: true },
  'image/png': { nombre: 'PNG', extension: '.png', extensiones: ['.png'], imagen: true },
  'image/webp': { nombre: 'WebP', extension: '.webp', extensiones: ['.webp'], imagen: true },
  'application/pdf': { nombre: 'PDF', extension: '.pdf', extensiones: ['.pdf'], imagen: false },
} as const satisfies Record<
  string,
  { nombre: string; extension: string; extensiones: readonly string[]; imagen: boolean }
>;

export type TipoDeArchivo = keyof typeof TIPOS_DE_ARCHIVO;

export function esTipoDeArchivo(mime: string): mime is TipoDeArchivo {
  return Object.hasOwn(TIPOS_DE_ARCHIVO, mime);
}

/** Lo que ofrece el selector de archivos: los tipos aceptados y sus extensiones (RN-98). */
export const ARCHIVOS_ACEPTADOS = Object.entries(TIPOS_DE_ARCHIVO)
  .flatMap(([mime, { extensiones }]) => [mime, ...extensiones])
  .join(',');

/** Lo que ofrece la cámara del teléfono: solo fotos (O.5). */
export const FOTOS_ACEPTADAS = Object.entries(TIPOS_DE_ARCHIVO)
  .filter(([, { imagen }]) => imagen)
  .map(([mime]) => mime)
  .join(',');

/**
 * Si un archivo elegido es una foto que el navegador puede mostrar antes de enviarla: por su tipo o,
 * si el navegador no lo informa, por su extensión.
 */
export function esFotoElegida(archivo: { name: string; type: string }): boolean {
  if (archivo.type) return esTipoDeArchivo(archivo.type) && TIPOS_DE_ARCHIVO[archivo.type].imagen;
  const nombre = archivo.name.toLowerCase();
  return Object.values(TIPOS_DE_ARCHIVO).some(
    ({ imagen, extensiones }) => imagen && extensiones.some((valida) => nombre.endsWith(valida)),
  );
}

/** Resolución máxima de una imagen, en megapíxeles (supuesto de T4.1). */
export const MAXIMO_DE_MEGAPIXELES = 64;

/**
 * Nombre con que se descarga un documento: el original, con la extensión de su tipo real. Si el
 * original no la tiene (una foto «boleta.png» que es JPEG), se le agrega.
 */
export function nombreParaDescargar(nombre: string, mime: string): string {
  if (!esTipoDeArchivo(mime)) return nombre;
  const { extension, extensiones } = TIPOS_DE_ARCHIVO[mime];
  const minusculas = nombre.toLowerCase();
  return extensiones.some((valida) => minusculas.endsWith(valida))
    ? nombre
    : `${nombre}${extension}`;
}

/**
 * Registros en que se carga un documento (RN-102): la tarjeta (T4.1), y los respaldos de una
 * rendición, generales o de uno de sus gastos (E.4, T4.3).
 */
export const VINCULOS_DE_CARGA = ['TARJETA', 'RENDICION', 'GASTO'] as const;

export type VinculoDeCarga = (typeof VINCULOS_DE_CARGA)[number];

/** Cómo llegó el archivo: elegido entre los del equipo, o tomado con la cámara (O.5, T4.3). */
export const ORIGENES_DE_CARGA = ['CARGA', 'CAMARA'] as const;

/** Cómo llegó un archivo cargado, como lo dicen la pantalla y la bitácora. */
export const NOMBRES_DEL_ORIGEN_DE_CARGA = {
  CARGA: 'Archivo del equipo',
  CAMARA: 'Cámara del teléfono',
} as const satisfies Record<(typeof ORIGENES_DE_CARGA)[number], string>;

/**
 * Giro de una foto antes de guardarla, en grados y en el sentido del reloj (O.5): la persona la
 * revisa y puede girarla. Se aplica después de la orientación que trae la foto.
 */
export const GIROS_DE_FOTO = ['0', '90', '180', '270'] as const;

export type GiroElegido = (typeof GIROS_DE_FOTO)[number];

/** El giro siguiente de «Girar»: un cuarto de vuelta en el sentido del reloj. */
export function giroSiguiente(giro: GiroElegido): GiroElegido {
  return GIROS_DE_FOTO[(GIROS_DE_FOTO.indexOf(giro) + 1) % GIROS_DE_FOTO.length] ?? '0';
}

/**
 * Lo que impide enviar un archivo elegido, revisado en el navegador antes de enviarlo, con los
 * mismos mensajes del servidor, o null. El servidor lo comprueba igual, por el contenido (RN-98).
 */
export function problemaDelArchivoElegido(
  archivo: { name: string; size: number; type: string },
  maximoMb: number,
): string | null {
  if (archivo.size === 0) return 'El archivo está vacío. Elija otro.';
  if (archivo.size > maximoMb * 1024 * 1024) {
    return `El archivo pesa más de ${maximoMb} MB. Elija uno más liviano.`;
  }
  const nombre = archivo.name.toLowerCase();
  if (archivo.type.startsWith('image/hei') || /\.hei[cf]$/.test(nombre)) {
    return 'Las fotos HEIC no se aceptan. Tome la foto desde la plataforma o guárdela como JPEG.';
  }
  // Un tipo que el navegador no reconoce llega vacío: lo decide el servidor, por el contenido.
  if (archivo.type !== '' && !esTipoDeArchivo(archivo.type)) {
    return 'El archivo debe ser una imagen JPEG, PNG o WebP, o un PDF.';
  }
  return null;
}

/**
 * Carga de un documento (E.4, E.5, RN-102): el archivo, el registro al que se vincula y su tipo. El
 * servidor comprueba después el contenido del archivo, su tamaño y el tipo documental.
 */
export const esquemaDeCarga = z.object({
  archivo: z.instanceof(File, { error: 'Elija una imagen JPEG, PNG o WebP, o un PDF.' }),
  vinculo: z.enum(VINCULOS_DE_CARGA, { error: 'Falta el registro del documento.' }),
  vinculoId: z.uuid('Falta el registro del documento.'),
  tipoDocumentalId: z.uuid('Elija el tipo de documento.'),
  origen: z.enum(ORIGENES_DE_CARGA, { error: 'El origen del archivo no es válido.' }),
  giro: z.enum(GIROS_DE_FOTO, { error: 'El giro de la foto no es válido.' }).default('0'),
});

export type CargaDeDocumento = z.output<typeof esquemaDeCarga>;

// Versiones y anulación de un documento (T8.2: I.8, RN-101; docs/05-reglas-de-negocio.md,
// sección 7).

/**
 * Cómo cambia una persona un documento: el de una tarjeta, con los permisos sobre la unidad que la
 * custodia; un respaldo de una rendición o de un gasto, solo quien rinde y en borrador. Un documento
 * que genera la plataforma, el archivo original de una carga masiva y un adjunto de un ticket no
 * reciben versiones nuevas ni se anulan así (null).
 */
export function claseDelDocumento(documento: {
  plantilla: string | null;
  loteCargaId: string | null;
  ticketId: string | null;
  rendicionId: string | null;
  tarjetaId: string | null;
}): 'TARJETA' | 'RESPALDO' | null {
  if (documento.plantilla || documento.loteCargaId || documento.ticketId) return null;
  if (documento.rendicionId) return 'RESPALDO';
  if (documento.tarjetaId) return 'TARJETA';
  return null;
}

const documentoId = z.uuid('Falta el documento.');

/**
 * «Nueva versión» de un documento que cargó una persona (RN-101): el archivo nuevo, con las reglas
 * de la carga, y el motivo. Conserva el tipo de documento y el registro de la versión anterior.
 */
export const esquemaDeNuevaVersion = z.object({
  documentoId,
  archivo: esquemaDeCarga.shape.archivo,
  motivo: motivoEscrito,
  origen: esquemaDeCarga.shape.origen.default('CARGA'),
  giro: esquemaDeCarga.shape.giro,
});

export type NuevaVersionDeDocumento = z.output<typeof esquemaDeNuevaVersion>;

/** «Anular» un documento (RN-101): con un motivo escrito. Sigue en el repositorio, «Anulado». */
export const esquemaDeAnulacionDeDocumento = z.object({ documentoId, motivo: motivoEscrito });

export type AnulacionDeDocumento = z.output<typeof esquemaDeAnulacionDeDocumento>;

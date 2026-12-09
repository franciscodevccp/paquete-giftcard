import { fileTypeFromBuffer } from 'file-type';
import sharp from 'sharp';

import {
  esTipoDeArchivo,
  MAXIMO_DE_MEGAPIXELES,
  TIPOS_DE_ARCHIVO,
  type TipoDeArchivo,
} from '@/lib/documentos';
import { ErrorDeValidacion } from '@/server/errores';
import { huellaDelArchivo } from '@/server/pdf/autenticidad';

/**
 * Preparación de un archivo antes de guardarlo como documento (RN-97 a RN-100;
 * docs/08-seguridad.md, sección 5). El tipo se comprueba por el contenido, no por la extensión ni
 * por lo que declara el navegador. Las imágenes se vuelven a codificar en su mismo formato, con la
 * orientación de la foto aplicada y sin metadatos, y la huella es la del archivo que se guardará.
 */

export type ArchivoRecibido = { nombre: string; contenido: Uint8Array };

export type ArchivoPreparado = {
  /** Nombre original, limpio: es un dato del documento, no la clave en el almacén. */
  nombre: string;
  mime: TipoDeArchivo;
  contenido: Uint8Array;
  tamanoBytes: number;
  /** SHA-256 del archivo que se guarda (RN-100). */
  sha256: string;
};

/** Largo máximo del nombre original (supuesto de T4.1). */
export const LARGO_MAXIMO_DEL_NOMBRE = 200;

const PIXELES_MAXIMOS = MAXIMO_DE_MEGAPIXELES * 1_000_000;

const rechazo = (mensaje: string, campo: string) => new ErrorDeValidacion({ [campo]: [mensaje] });

/**
 * El nombre original sin caracteres de control ni de formato (como el que invierte el texto para
 * disfrazar una extensión) y sin separadores de carpetas, hasta 200 caracteres. Si hay que
 * recortarlo, conserva su extensión.
 */
export function nombreLimpio(nombre: string): string {
  const limpio = nombre
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/[\\/]/g, '_')
    .trim();
  if (limpio === '') return 'archivo';
  if (limpio.length <= LARGO_MAXIMO_DEL_NOMBRE) return limpio;
  const punto = limpio.lastIndexOf('.');
  const extension = punto > 0 && limpio.length - punto <= 10 ? limpio.slice(punto) : '';
  return limpio.slice(0, LARGO_MAXIMO_DEL_NOMBRE - extension.length) + extension;
}

/** Giro de una foto, en grados y en el sentido del reloj (O.5). */
export type GiroDeFoto = 0 | 90 | 180 | 270;

/**
 * La imagen en su mismo formato, con la orientación aplicada y sin metadatos (RN-99), y girada si la
 * persona lo pidió al revisarla (O.5).
 */
async function recodificar(
  contenido: Uint8Array,
  mime: TipoDeArchivo,
  giro: GiroDeFoto,
): Promise<Uint8Array> {
  // sharp no copia los metadatos a la imagen nueva: ni la ubicación, ni la fecha, ni el teléfono.
  // `failOn: 'warning'` es el nivel que su documentación pide para archivos de terceros: rechaza
  // también una imagen con datos dañados.
  const orientada = sharp(contenido, {
    limitInputPixels: PIXELES_MAXIMOS,
    failOn: 'warning',
  }).autoOrient();
  // sharp admite la orientación y, después, un solo giro con ángulo en la misma operación.
  const imagen = giro === 0 ? orientada : orientada.rotate(giro);
  const salida =
    mime === 'image/jpeg'
      ? imagen.jpeg({ quality: 85 })
      : mime === 'image/png'
        ? imagen.png()
        : imagen.webp({ quality: 85 });
  return new Uint8Array(await salida.toBuffer());
}

/**
 * Valida y prepara el archivo: no vacío, hasta `maximoMb` megabytes (`documento.tamano_max_mb`),
 * una imagen JPEG, PNG o WebP o un PDF según su contenido. Si no cumple, el error va al campo
 * `campo` del formulario. Una imagen se guarda con el giro pedido (O.5); un PDF no se gira.
 */
export async function prepararArchivo(
  archivo: ArchivoRecibido,
  maximoMb: number,
  { campo = 'archivo', giro = 0 }: { campo?: string; giro?: GiroDeFoto } = {},
): Promise<ArchivoPreparado> {
  const { contenido } = archivo;
  if (contenido.byteLength === 0) throw rechazo('El archivo está vacío. Elija otro.', campo);
  if (contenido.byteLength > maximoMb * 1024 * 1024) {
    throw rechazo(`El archivo pesa más de ${maximoMb} MB. Elija uno más liviano.`, campo);
  }

  const detectado = await fileTypeFromBuffer(contenido);
  // HEIC y HEIF, también sus secuencias: el formato de las fotos del iPhone.
  if (detectado?.mime.startsWith('image/hei')) {
    throw rechazo(
      'Las fotos HEIC no se aceptan. Tome la foto desde la plataforma o guárdela como JPEG.',
      campo,
    );
  }
  if (!detectado || !esTipoDeArchivo(detectado.mime)) {
    throw rechazo('El archivo debe ser una imagen JPEG, PNG o WebP, o un PDF.', campo);
  }
  const mime = detectado.mime;

  let guardado: Uint8Array;
  if (TIPOS_DE_ARCHIVO[mime].imagen) {
    try {
      guardado = await recodificar(contenido, mime, giro);
    } catch (error) {
      const mensaje = error instanceof Error ? error.message : '';
      throw rechazo(
        /pixel limit/i.test(mensaje)
          ? `La imagen supera los ${MAXIMO_DE_MEGAPIXELES} megapíxeles. Envíe una de menor resolución.`
          : 'No se pudo leer la imagen. Revise que el archivo no esté dañado.',
        campo,
      );
    }
  } else {
    // Un PDF se guarda tal como llega, después de comprobar su cabecera.
    if (new TextDecoder().decode(contenido.subarray(0, 5)) !== '%PDF-') {
      throw rechazo('El archivo debe ser una imagen JPEG, PNG o WebP, o un PDF.', campo);
    }
    if (giro !== 0)
      throw rechazo('Solo se giran las fotos: un PDF se guarda tal como llega.', 'giro');
    guardado = contenido;
  }

  return {
    nombre: nombreLimpio(archivo.nombre),
    mime,
    contenido: guardado,
    tamanoBytes: guardado.byteLength,
    sha256: huellaDelArchivo(guardado),
  };
}

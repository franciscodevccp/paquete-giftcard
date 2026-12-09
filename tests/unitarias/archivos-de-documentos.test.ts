import { createHash } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';

import sharp from 'sharp';
import { describe, expect, test } from 'vitest';

import { nombreParaDescargar } from '@/lib/documentos';
import { ErrorDeValidacion } from '@/server/errores';
import { disposicion } from '@/server/exportaciones/respuesta';
import {
  LARGO_MAXIMO_DEL_NOMBRE,
  nombreLimpio,
  prepararArchivo,
} from '@/server/servicios/archivos-de-documentos';

/**
 * Preparación de un archivo antes de guardarlo (T4.1: E.5, I.5; RN-97 a RN-100). Las imágenes de
 * prueba se crean aquí con sharp: ninguna es una boleta real.
 */

const MAXIMO_MB = 10;
const TIPOS_ACEPTADOS = 'El archivo debe ser una imagen JPEG, PNG o WebP, o un PDF.';
const sha256 = (contenido: Uint8Array) => createHash('sha256').update(contenido).digest('hex');
const texto = (contenido: string) => new TextEncoder().encode(contenido);

/** El error de cada campo con que se rechaza el archivo. */
async function rechazoDe(promesa: Promise<unknown>): Promise<Record<string, string[]>> {
  try {
    await promesa;
  } catch (error) {
    if (error instanceof ErrorDeValidacion) return error.campos;
    throw error;
  }
  throw new Error('Se esperaba que el archivo se rechazara.');
}

/** Una imagen lisa de 40 × 20 píxeles. */
const imagen = () =>
  sharp({
    create: { width: 40, height: 20, channels: 3, background: { r: 200, g: 40, b: 40 } },
  });

/**
 * Una foto «tomada de lado» (orientación 6: se ve girada 90°), con la marca y el modelo del teléfono
 * y la ubicación en sus metadatos, como la entrega una cámara.
 */
async function fotoConMetadatos(): Promise<Uint8Array> {
  const salida = await imagen()
    .jpeg()
    .withExif({
      IFD0: { Make: 'TelefonoDePrueba', Model: 'ModeloSecreto' },
      IFD3: {
        GPSLatitudeRef: 'S',
        GPSLatitude: '36/1 49/1 37/1',
        GPSLongitudeRef: 'W',
        GPSLongitude: '73/1 3/1 0/1',
      },
    })
    .withMetadata({ orientation: 6 })
    .toBuffer();
  return new Uint8Array(salida);
}

/** Un PDF mínimo, que se guarda tal como llega. */
const PDF = texto(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
);

/** Un trozo de PNG: largo, tipo, datos y su CRC. */
function trozo(tipo: string, datos: Uint8Array): Uint8Array {
  const tipoYDatos = Buffer.concat([Buffer.from(tipo, 'latin1'), datos]);
  const largo = Buffer.alloc(4);
  largo.writeUInt32BE(datos.byteLength);
  const control = Buffer.alloc(4);
  control.writeUInt32BE(crc32(tipoYDatos));
  return Buffer.concat([largo, tipoYDatos, control]);
}

/**
 * Un PNG de pocos bytes que declara 10.000 × 10.000 píxeles (100 megapíxeles): al abrirlo, ocuparía
 * cientos de megabytes de memoria.
 */
function pngEnorme(): Uint8Array {
  const cabecera = Buffer.alloc(13);
  cabecera.writeUInt32BE(10_000, 0);
  cabecera.writeUInt32BE(10_000, 4);
  cabecera.set([8, 0, 0, 0, 0], 8); // 8 bits, escala de grises, sin entrelazado
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    trozo('IHDR', cabecera),
    trozo('IDAT', deflateSync(Buffer.alloc(10_001))),
    trozo('IEND', new Uint8Array()),
  ]);
}

describe('E.5 I.5 preparación de los documentos', () => {
  test('E.5 RN-98 un ejecutable renombrado como imagen se rechaza', async () => {
    // Un programa de Windows empieza con «MZ», aunque se llame boleta.jpg.
    const ejecutable = new Uint8Array(512);
    ejecutable.set(texto('MZ'), 0);
    expect(
      await rechazoDe(prepararArchivo({ nombre: 'boleta.jpg', contenido: ejecutable }, 10)),
    ).toEqual({ archivo: [TIPOS_ACEPTADOS] });
  });

  test('E.5 RN-98 una página web, un SVG o un texto renombrados como imagen o PDF se rechazan', async () => {
    for (const [nombre, contenido] of [
      ['boleta.png', '<!doctype html><html><script>alert(1)</script></html>'],
      ['factura.jpg', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'],
      ['comprobante.pdf', 'Esto no es un PDF'],
    ] as const) {
      expect(
        await rechazoDe(prepararArchivo({ nombre, contenido: texto(contenido) }, 10)),
        nombre,
      ).toEqual({ archivo: [TIPOS_ACEPTADOS] });
    }
  });

  test('E.5 RN-97 RN-98 acepta JPEG, PNG, WebP y PDF según su contenido, no según su nombre', async () => {
    const casos = [
      ['boleta.jpg', new Uint8Array(await imagen().jpeg().toBuffer()), 'image/jpeg'],
      ['boleta.png', new Uint8Array(await imagen().png().toBuffer()), 'image/png'],
      ['boleta.webp', new Uint8Array(await imagen().webp().toBuffer()), 'image/webp'],
      ['factura.pdf', PDF, 'application/pdf'],
      // Un JPEG con nombre de PNG, y un PDF sin extensión, valen por lo que son.
      ['foto.png', new Uint8Array(await imagen().jpeg().toBuffer()), 'image/jpeg'],
      ['documento', PDF, 'application/pdf'],
    ] as const;
    for (const [nombre, contenido, mime] of casos) {
      const preparado = await prepararArchivo({ nombre, contenido }, MAXIMO_MB);
      expect(preparado.mime, nombre).toBe(mime);
      expect(preparado.nombre).toBe(nombre);
    }
  });

  test('E.5 RN-97 una foto HEIC recibe su propio mensaje', async () => {
    // Cabecera de un archivo HEIC, como el de las fotos del iPhone.
    const heic = new Uint8Array(64);
    heic.set([0, 0, 0, 0x18], 0);
    heic.set(texto('ftypheic'), 4);
    heic.set(texto('mif1heic'), 16);
    expect(
      await rechazoDe(prepararArchivo({ nombre: 'IMG_0001.HEIC', contenido: heic }, 10)),
    ).toEqual({
      archivo: [
        'Las fotos HEIC no se aceptan. Tome la foto desde la plataforma o guárdela como JPEG.',
      ],
    });
  });

  test('E.5 RN-97 rechaza un archivo vacío o más pesado que el máximo del parámetro', async () => {
    expect(
      await rechazoDe(prepararArchivo({ nombre: 'vacio.pdf', contenido: new Uint8Array() }, 10)),
    ).toEqual({ archivo: ['El archivo está vacío. Elija otro.'] });

    // Con un máximo de 1 MB: un byte más se rechaza, y el máximo exacto pasa.
    const pesado = new Uint8Array(1024 * 1024 + 1);
    pesado.set(PDF);
    expect(
      await rechazoDe(prepararArchivo({ nombre: 'pesado.pdf', contenido: pesado }, 1)),
    ).toEqual({ archivo: ['El archivo pesa más de 1 MB. Elija uno más liviano.'] });
    const justo = pesado.subarray(0, 1024 * 1024);
    expect((await prepararArchivo({ nombre: 'justo.pdf', contenido: justo }, 1)).tamanoBytes).toBe(
      1024 * 1024,
    );
  });

  test('I.5 RN-99 la foto se guarda sin metadatos: sin ubicación ni datos del teléfono, y derecha', async () => {
    const foto = await fotoConMetadatos();
    // La foto de prueba trae lo que la plataforma debe quitar.
    const original = await sharp(foto).metadata();
    expect(original.orientation).toBe(6);
    expect(original.exif).toBeDefined();
    expect(Buffer.from(foto).includes('ModeloSecreto')).toBe(true);

    const preparado = await prepararArchivo({ nombre: 'boleta.jpg', contenido: foto }, MAXIMO_MB);

    const guardado = await sharp(preparado.contenido).metadata();
    expect(guardado.format).toBe('jpeg');
    expect(guardado.exif).toBeUndefined();
    expect(guardado.orientation).toBeUndefined();
    expect(Buffer.from(preparado.contenido).includes('ModeloSecreto')).toBe(false);
    expect(Buffer.from(preparado.contenido).includes('TelefonoDePrueba')).toBe(false);
    // La orientación se aplicó a los píxeles: la foto de 40 × 20 queda de 20 × 40.
    expect([guardado.width, guardado.height]).toEqual([20, 40]);
  });

  test('I.5 RN-99 rechaza una imagen de más de 64 megapíxeles, aunque pese poco', async () => {
    const enorme = pngEnorme();
    expect(enorme.byteLength).toBeLessThan(1024);
    expect(
      await rechazoDe(prepararArchivo({ nombre: 'boleta.png', contenido: enorme }, 10)),
    ).toEqual({ archivo: ['La imagen supera los 64 megapíxeles. Envíe una de menor resolución.'] });
  });

  test('I.5 RN-99 rechaza una imagen dañada', async () => {
    const entera = new Uint8Array(await imagen().jpeg().toBuffer());
    const cortada = entera.subarray(0, Math.floor(entera.byteLength / 2));
    expect(
      await rechazoDe(prepararArchivo({ nombre: 'boleta.jpg', contenido: cortada }, 10)),
    ).toEqual({ archivo: ['No se pudo leer la imagen. Revise que el archivo no esté dañado.'] });
  });

  test('I.5 RN-100 la huella y el tamaño son los del archivo que se guarda', async () => {
    const foto = await fotoConMetadatos();
    const imagenPreparada = await prepararArchivo({ nombre: 'boleta.jpg', contenido: foto }, 10);
    expect(imagenPreparada.sha256).toBe(sha256(imagenPreparada.contenido));
    expect(imagenPreparada.sha256).not.toBe(sha256(foto));
    expect(imagenPreparada.tamanoBytes).toBe(imagenPreparada.contenido.byteLength);

    // Un PDF se guarda tal como llega.
    const pdf = await prepararArchivo({ nombre: 'factura.pdf', contenido: PDF }, 10);
    expect(pdf.contenido).toEqual(PDF);
    expect(pdf.sha256).toBe(sha256(PDF));
    expect(pdf.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  test('I.5 el nombre original se guarda sin caracteres de control ni carpetas, hasta 200 caracteres', () => {
    expect(nombreLimpio('boleta de diciembre.jpg')).toBe('boleta de diciembre.jpg');
    expect(nombreLimpio('Ñandú y acentos.pdf')).toBe('Ñandú y acentos.pdf');
    expect(nombreLimpio('../../etc/passwd')).toBe('.._.._etc_passwd');
    expect(nombreLimpio('C:\\Users\\boleta.jpg')).toBe('C:_Users_boleta.jpg');
    // El carácter que invierte el texto disfrazaría «factura‮gpj.exe» como «factura exe.jpg».
    expect(nombreLimpio('factura\u202Egpj.exe')).toBe('facturagpj.exe');
    expect(nombreLimpio('linea\nnueva\t.pdf')).toBe('lineanueva.pdf');
    expect(nombreLimpio('   ')).toBe('archivo');

    const largo = nombreLimpio(`${'a'.repeat(300)}.jpeg`);
    expect(largo).toHaveLength(LARGO_MAXIMO_DEL_NOMBRE);
    expect(largo.endsWith('.jpeg')).toBe(true);
  });
});

describe('RN-103 entrega de los documentos', () => {
  test('I.5 el nombre de la descarga lleva la extensión del tipo real del archivo', () => {
    expect(nombreParaDescargar('boleta.jpg', 'image/jpeg')).toBe('boleta.jpg');
    expect(nombreParaDescargar('BOLETA.JPEG', 'image/jpeg')).toBe('BOLETA.JPEG');
    expect(nombreParaDescargar('foto.png', 'image/jpeg')).toBe('foto.png.jpg');
    expect(nombreParaDescargar('documento', 'application/pdf')).toBe('documento.pdf');
    expect(nombreParaDescargar('captura.webp', 'image/webp')).toBe('captura.webp');
  });

  test('BASE el nombre del archivo va en ASCII para los navegadores antiguos y completo en UTF-8', () => {
    expect(disposicion('attachment', 'acta-de-entrega-ASG-2026-000001.pdf')).toBe(
      `attachment; filename="acta-de-entrega-ASG-2026-000001.pdf"; filename*=UTF-8''acta-de-entrega-ASG-2026-000001.pdf`,
    );
    expect(disposicion('inline', 'Boleta Ñuñoa "final" (1).jpg')).toBe(
      `inline; filename="Boleta Nunoa _final_ (1).jpg"; filename*=UTF-8''Boleta%20%C3%91u%C3%B1oa%20%22final%22%20%281%29.jpg`,
    );
  });
});

describe('O.5 giro de la foto', () => {
  /** Una foto PNG de 40 × 20: la mitad izquierda roja y la derecha azul, para ver hacia dónde gira. */
  async function mitades(): Promise<Uint8Array> {
    const salida = await sharp({
      create: { width: 40, height: 20, channels: 3, background: { r: 0, g: 0, b: 255 } },
    })
      .composite([
        {
          input: {
            create: { width: 20, height: 20, channels: 3, background: { r: 255, g: 0, b: 0 } },
          },
          left: 0,
          top: 0,
        },
      ])
      .png()
      .toBuffer();
    return new Uint8Array(salida);
  }

  /** Ancho, alto y el color dominante de la esquina superior izquierda de la imagen guardada. */
  async function resultado(contenido: Uint8Array) {
    const { data, info } = await sharp(contenido).raw().toBuffer({ resolveWithObject: true });
    const [rojo = 0, , azul = 0] = data.subarray(0, info.channels);
    return { ancho: info.width, alto: info.height, arriba: rojo > azul ? 'rojo' : 'azul' };
  }

  test('O.5 la foto se gira en el sentido del reloj, un cuarto de vuelta por vez', async () => {
    const foto = await mitades();
    const girada = async (giro: 0 | 90 | 180 | 270) =>
      resultado(
        (await prepararArchivo({ nombre: 'boleta.png', contenido: foto }, MAXIMO_MB, { giro }))
          .contenido,
      );
    // Sin girar, la mitad roja queda a la izquierda: arriba a la izquierda es rojo.
    expect(await girada(0)).toEqual({ ancho: 40, alto: 20, arriba: 'rojo' });
    // Un cuarto de vuelta: lo de la izquierda queda arriba.
    expect(await girada(90)).toEqual({ ancho: 20, alto: 40, arriba: 'rojo' });
    // Media vuelta: la mitad roja queda a la derecha.
    expect(await girada(180)).toEqual({ ancho: 40, alto: 20, arriba: 'azul' });
    // Tres cuartos: lo de la izquierda queda abajo.
    expect(await girada(270)).toEqual({ ancho: 20, alto: 40, arriba: 'azul' });
  });

  test('O.5 el giro se aplica después de la orientación que trae la foto, y sin metadatos', async () => {
    // La foto de lado (orientación 6) queda derecha, de 20 × 40, y el cuarto de vuelta la deja de 40 × 20.
    const preparado = await prepararArchivo(
      { nombre: 'boleta.jpg', contenido: await fotoConMetadatos() },
      MAXIMO_MB,
      { giro: 90 },
    );
    const guardado = await sharp(preparado.contenido).metadata();
    expect([guardado.width, guardado.height]).toEqual([40, 20]);
    expect(guardado.exif).toBeUndefined();
    expect(guardado.orientation).toBeUndefined();
    expect(preparado.sha256).toBe(sha256(preparado.contenido));
  });

  test('O.5 un PDF no se gira: se guarda tal como llega', async () => {
    expect(
      await rechazoDe(
        prepararArchivo({ nombre: 'factura.pdf', contenido: PDF }, MAXIMO_MB, { giro: 90 }),
      ),
    ).toEqual({ giro: ['Solo se giran las fotos: un PDF se guarda tal como llega.'] });
    const igual = await prepararArchivo({ nombre: 'factura.pdf', contenido: PDF }, MAXIMO_MB, {
      giro: 0,
    });
    expect(igual.contenido).toEqual(PDF);
  });
});

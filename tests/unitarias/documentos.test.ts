import { describe, expect, test } from 'vitest';

import {
  ARCHIVOS_ACEPTADOS,
  esFotoElegida,
  esquemaDeVerificacion,
  FOTOS_ACEPTADAS,
  giroSiguiente,
  INSTITUCION,
  nombreDelDocumento,
  normalizarCodigoDeVerificacion,
  PLATAFORMA,
  problemaDelArchivoElegido,
  type ContenidoDeDocumento,
} from '@/lib/documentos';
import { cantidadDeRespaldos } from '@/lib/rendiciones';
import {
  huellaDelArchivo,
  huellaDelContenido,
  nuevoCodigoDeVerificacion,
} from '@/server/pdf/autenticidad';
import { definicionDelDocumento, generarPdf } from '@/server/pdf/motor';

const FORMATO_DEL_CODIGO = /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/;

function contenidoDePrueba(cambios: Partial<ContenidoDeDocumento> = {}): ContenidoDeDocumento {
  return {
    formato: 1,
    plantilla: 'ACTA_ENTREGA',
    titulo: 'Acta de entrega',
    institucion: INSTITUCION,
    plataforma: PLATAFORMA,
    folio: 'ASG-2026-000001',
    codigo: '7KQ2-M9XD-4TRA',
    urlDeVerificacion: 'https://plataforma.example/documentos/verificar?codigo=7KQ2-M9XD-4TRA',
    emitidoEn: '2026-12-08T15:30:00.000Z',
    emisor: 'Ana Pérez',
    demo: false,
    secciones: [
      {
        titulo: 'Entrega',
        datos: [
          { etiqueta: 'Fecha de entrega', valor: '08-12-2026' },
          { etiqueta: 'Recibe', valor: 'Bruno Soto · Encargado de residencia' },
        ],
      },
    ],
    tabla: {
      titulo: 'Tarjetas entregadas',
      columnas: [
        { titulo: 'N.°', derecha: false, expandir: false },
        { titulo: 'Identificador de la tarjeta', derecha: false, expandir: true },
        { titulo: 'Monto asignado', derecha: true, expandir: false },
      ],
      filas: [
        ['1', 'GC-0001', '$50.000'],
        ['2', 'GC-0002', '$70.000'],
      ],
      total: ['', 'Total: 2 tarjetas', '$120.000'],
    },
    nota: 'Con esta entrega, las tarjetas quedan a cargo de Bruno Soto.',
    firmas: [
      { rol: 'Entrega', nombre: 'Ana Pérez' },
      { rol: 'Recibe', nombre: 'Bruno Soto' },
    ],
    ...cambios,
  };
}

/** Los textos que imprime un nodo de pdfmake, en orden: sus cadenas y sus propiedades `text`. */
function textos(nodo: unknown): string[] {
  if (typeof nodo === 'string') return [nodo];
  if (Array.isArray(nodo)) return nodo.flatMap(textos);
  if (nodo === null || typeof nodo !== 'object') return [];
  const { text, stack, columns, table, body } = nodo as Record<string, unknown>;
  return [text, stack, columns, table, body].flatMap((hijo) =>
    hijo === undefined ? [] : textos(hijo),
  );
}

/** Páginas de un PDF de pdfkit: sus objetos `/Type /Page`, sin el árbol `/Type /Pages`. */
function paginas(pdf: Uint8Array): number {
  return (
    Buffer.from(pdf)
      .toString('latin1')
      .match(/\/Type \/Page[^s]/g)?.length ?? 0
  );
}

describe('O.4 código de verificación', () => {
  test('O.4 cada código tiene 12 caracteres del alfabeto de Crockford, en tres grupos, y no se repite', () => {
    const codigos = Array.from({ length: 500 }, nuevoCodigoDeVerificacion);

    expect(codigos.filter((codigo) => !FORMATO_DEL_CODIGO.test(codigo))).toEqual([]);
    expect(new Set(codigos).size).toBe(500);
  });

  test('O.4 el código escrito se normaliza: mayúsculas, sin espacios ni guiones, O por cero e I o L por uno', () => {
    expect(normalizarCodigoDeVerificacion('7KQ2-M9XD-4TRA')).toBe('7KQ2-M9XD-4TRA');
    expect(normalizarCodigoDeVerificacion(' 7kq2 m9xd 4tra ')).toBe('7KQ2-M9XD-4TRA');
    expect(normalizarCodigoDeVerificacion('7kq2m9xd4tra')).toBe('7KQ2-M9XD-4TRA');
    expect(normalizarCodigoDeVerificacion('oilO-Ll00-0000')).toBe('0110-1100-0000');
  });

  test('O.4 la dirección completa del QR también sirve como código', () => {
    expect(
      normalizarCodigoDeVerificacion(
        'https://plataforma.example/documentos/verificar?codigo=7KQ2-M9XD-4TRA',
      ),
    ).toBe('7KQ2-M9XD-4TRA');
    expect(
      normalizarCodigoDeVerificacion(
        'https://x.example/documentos/verificar?codigo=7kq2%2Dm9xd%2D4tra',
      ),
    ).toBe('7KQ2-M9XD-4TRA');
    expect(normalizarCodigoDeVerificacion('https://x.example/?otro=1&codigo=7KQ2M9XD4TRA#a')).toBe(
      '7KQ2-M9XD-4TRA',
    );
  });

  test('O.4 un texto que no es un código no se acepta', () => {
    for (const texto of [
      '',
      '7KQ2-M9XD-4TR',
      '7KQ2-M9XD-4TRAA',
      'UUUU-UUUU-UUUU',
      '7KQ2_M9XD_4TRA',
      'https://x.example/documentos/verificar?codigo=%E0%A4%A',
      'https://x.example/documentos/verificar?codigo=',
    ]) {
      expect(normalizarCodigoDeVerificacion(texto), texto).toBeNull();
    }
  });

  test('O.4 la verificación pide el código y explica su formato', () => {
    const errorDe = (codigo: string) =>
      esquemaDeVerificacion.safeParse({ codigo }).error?.issues.map((issue) => issue.message);

    expect(errorDe('   ')).toEqual(['Escriba el código de verificación.']);
    expect(errorDe('7KQ2')).toEqual(['El código tiene 12 letras y números, como 7KQ2-M9XD-4TRA.']);
    expect(errorDe('x'.repeat(301))).toEqual([
      'El código tiene 12 letras y números, como 7KQ2-M9XD-4TRA.',
    ]);
    expect(esquemaDeVerificacion.parse({ codigo: ' 7kq2 m9xd 4tra ' })).toEqual({
      codigo: '7kq2 m9xd 4tra',
    });
  });
});

describe('O.4 D.5 motor de PDF', () => {
  test('O.4 la huella del contenido no depende del orden de las claves y cambia con cualquier dato', () => {
    const contenido = contenidoDePrueba();
    const huella = huellaDelContenido(contenido);
    const reordenado = Object.fromEntries(Object.entries(contenido).reverse());

    expect(huella).toMatch(/^[0-9a-f]{64}$/);
    expect(huellaDelContenido(reordenado)).toBe(huella);
    expect(huellaDelContenido(contenidoDePrueba({ emisor: 'Ana Perez' }))).not.toBe(huella);
    expect(huellaDelArchivo(new Uint8Array([1, 2, 3]))).toBe(
      '039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81',
    );
  });

  test('O.4 D.5 el documento lleva el folio, la emisión, sus datos, las firmas y, en cada página, el QR, el código y la huella', () => {
    const contenido = contenidoDePrueba();
    const huella = huellaDelContenido(contenido);
    const definicion = definicionDelDocumento(contenido, huella);
    const pie = definicion.footer?.(2, 3);

    expect(textos(definicion.header)).toEqual([INSTITUCION, PLATAFORMA, 'ASG-2026-000001']);
    expect(textos(definicion.content)).toEqual(
      expect.arrayContaining([
        'Acta de entrega',
        'Folio ASG-2026-000001',
        'Emitido el 08-12-2026 12:30 · Usuario emisor: Ana Pérez',
        'Fecha de entrega',
        '08-12-2026',
        'Bruno Soto · Encargado de residencia',
        'Identificador de la tarjeta',
        'GC-0002',
        '$70.000',
        'Total: 2 tarjetas',
        '$120.000',
        'Con esta entrega, las tarjetas quedan a cargo de Bruno Soto.',
        'Entrega',
        'Recibe',
      ]),
    );
    expect(pie).toMatchObject({ columns: [{ qr: contenido.urlDeVerificacion }, {}] });
    expect(textos(pie)).toEqual(
      expect.arrayContaining([
        'Código de verificación: 7KQ2-M9XD-4TRA',
        'Verifique este documento en https://plataforma.example/documentos/verificar con el código, o escanee el QR.',
        `Huella del contenido (SHA-256): ${huella}`,
        'Acta de entrega ASG-2026-000001 · Página 2 de 3',
      ]),
    );
    expect(definicion.info).toMatchObject({
      title: 'Acta de entrega ASG-2026-000001',
      subject: 'Código de verificación 7KQ2-M9XD-4TRA',
      creationDate: new Date('2026-12-08T15:30:00.000Z'),
    });
  });

  test('O.4 el documento de la DEMO dice que sus datos son ficticios', () => {
    const contenido = contenidoDePrueba({ demo: true });
    const definicion = definicionDelDocumento(contenido, huellaDelContenido(contenido));

    expect(textos(definicion.header)).toContain('Ambiente de demostración: datos ficticios');
  });

  test('O.4 D.5 el motor genera un PDF, y el mismo contenido da siempre el mismo archivo', async () => {
    const contenido = contenidoDePrueba();
    const huella = huellaDelContenido(contenido);

    const primero = await generarPdf(contenido, huella);
    const segundo = await generarPdf(contenido, huella);
    const otro = await generarPdf(contenidoDePrueba({ codigo: '0000-0000-0001' }), huella);

    expect(Buffer.from(primero.subarray(0, 5)).toString('latin1')).toBe('%PDF-');
    expect(Buffer.from(primero.subarray(-6)).toString('latin1')).toContain('%%EOF');
    expect(paginas(primero)).toBe(1);
    expect(huellaDelArchivo(segundo)).toBe(huellaDelArchivo(primero));
    expect(huellaDelArchivo(otro)).not.toBe(huellaDelArchivo(primero));
  });

  test('O.4 D.5 una tabla larga sigue en las páginas siguientes', async () => {
    const filas = Array.from({ length: 150 }, (_, indice) => [
      String(indice + 1),
      `GC-${String(indice + 1).padStart(4, '0')}`,
      '$10.000',
    ]);
    const contenido = contenidoDePrueba({
      tabla: {
        ...contenidoDePrueba().tabla,
        filas,
        total: ['', 'Total: 150 tarjetas', '$1.500.000'],
      },
    });

    expect(paginas(await generarPdf(contenido, huellaDelContenido(contenido)))).toBeGreaterThan(2);
  });

  test('O.4 el nombre del archivo lleva el documento y el folio', () => {
    expect(nombreDelDocumento('COMPROBANTE_ASIGNACION', 'ASG-2026-000001')).toBe(
      'comprobante-de-asignacion-ASG-2026-000001.pdf',
    );
    expect(nombreDelDocumento('ACTA_ENTREGA', 'ASG-2026-000001')).toBe(
      'acta-de-entrega-ASG-2026-000001.pdf',
    );
    expect(nombreDelDocumento('COMPROBANTE_TRASPASO', 'TRA-2026-000001')).toBe(
      'comprobante-de-traspaso-TRA-2026-000001.pdf',
    );
  });
});

describe('E.5 O.5 archivos elegidos en el navegador', () => {
  const MB = 1024 * 1024;
  const elegido = (name: string, type: string, size = 2048) => ({ name, type, size });

  test('E.5 el navegador revisa el archivo antes de enviarlo, con los mensajes del servidor', () => {
    expect(problemaDelArchivoElegido(elegido('boleta.jpg', 'image/jpeg'), 10)).toBeNull();
    expect(problemaDelArchivoElegido(elegido('factura.pdf', 'application/pdf'), 10)).toBeNull();
    // Sin tipo informado, decide el servidor por el contenido.
    expect(problemaDelArchivoElegido(elegido('boleta', ''), 10)).toBeNull();
    expect(problemaDelArchivoElegido(elegido('boleta.jpg', 'image/jpeg', 0), 10)).toBe(
      'El archivo está vacío. Elija otro.',
    );
    expect(problemaDelArchivoElegido(elegido('boleta.jpg', 'image/jpeg', 10 * MB + 1), 10)).toBe(
      'El archivo pesa más de 10 MB. Elija uno más liviano.',
    );
    expect(problemaDelArchivoElegido(elegido('boleta.jpg', 'image/jpeg', 10 * MB), 10)).toBeNull();
    const heic =
      'Las fotos HEIC no se aceptan. Tome la foto desde la plataforma o guárdela como JPEG.';
    expect(problemaDelArchivoElegido(elegido('IMG_0001.HEIC', ''), 10)).toBe(heic);
    expect(problemaDelArchivoElegido(elegido('foto', 'image/heif'), 10)).toBe(heic);
    expect(problemaDelArchivoElegido(elegido('boleta.html', 'text/html'), 10)).toBe(
      'El archivo debe ser una imagen JPEG, PNG o WebP, o un PDF.',
    );
  });

  test('O.5 la cámara ofrece solo fotos, y el selector, fotos y PDF con sus extensiones', () => {
    expect(FOTOS_ACEPTADAS).toBe('image/jpeg,image/png,image/webp');
    expect(ARCHIVOS_ACEPTADOS.split(',')).toEqual([
      'image/jpeg',
      '.jpg',
      '.jpeg',
      'image/png',
      '.png',
      'image/webp',
      '.webp',
      'application/pdf',
      '.pdf',
    ]);
    expect(esFotoElegida({ name: 'boleta.jpg', type: 'image/jpeg' })).toBe(true);
    expect(esFotoElegida({ name: 'FOTO.WEBP', type: '' })).toBe(true);
    expect(esFotoElegida({ name: 'factura.pdf', type: 'application/pdf' })).toBe(false);
    expect(esFotoElegida({ name: 'factura.pdf', type: '' })).toBe(false);
    expect(esFotoElegida({ name: 'IMG_0001.heic', type: 'image/heic' })).toBe(false);
  });

  test('O.5 «Girar» avanza un cuarto de vuelta y vuelve al inicio', () => {
    expect(giroSiguiente('0')).toBe('90');
    expect(giroSiguiente('90')).toBe('180');
    expect(giroSiguiente('180')).toBe('270');
    expect(giroSiguiente('270')).toBe('0');
  });

  test('E.4 la lista de gastos dice cuántos respaldos tiene cada uno', () => {
    expect(cantidadDeRespaldos(0)).toBe('Sin respaldos');
    expect(cantidadDeRespaldos(1)).toBe('1 respaldo');
    expect(cantidadDeRespaldos(1234)).toBe('1.234 respaldos');
  });
});

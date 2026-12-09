import { describe, expect, test } from 'vitest';

import {
  formatearTamanoDeArchivo,
  formatoDeDocumento,
  huellaAbreviada,
} from '@/lib/repositorio-de-documentos';

/** Repositorio de documentos (T8.1: I.5, I.6): lo que muestran la tabla y la vista previa. */
describe('I.5 I.6 formato de los documentos del repositorio', () => {
  test('I.5 muestra el tamaño en bytes, KB o MB, con coma decimal', () => {
    expect(formatearTamanoDeArchivo(0)).toBe('0 B');
    expect(formatearTamanoDeArchivo(1023)).toBe('1023 B');
    expect(formatearTamanoDeArchivo(1024)).toBe('1 KB');
    expect(formatearTamanoDeArchivo(12_595)).toBe('12,3 KB');
    expect(formatearTamanoDeArchivo(10 * 1024 * 1024)).toBe('10 MB');
    expect(formatearTamanoDeArchivo(4_404_019)).toBe('4,2 MB');
  });

  test('I.5 abrevia la huella SHA-256 en la tabla', () => {
    const huella = 'f1e2d3c4b5a6'.repeat(5) + 'abcd';
    expect(huellaAbreviada(huella)).toBe('f1e2d3c4b5a6…');
  });

  test('I.6 las imágenes y los PDF se ven en la página; un archivo de carga solo se descarga', () => {
    expect(formatoDeDocumento('image/jpeg')).toEqual({ formato: 'JPEG', vista: 'IMAGEN' });
    expect(formatoDeDocumento('image/png')).toEqual({ formato: 'PNG', vista: 'IMAGEN' });
    expect(formatoDeDocumento('image/webp')).toEqual({ formato: 'WebP', vista: 'IMAGEN' });
    expect(formatoDeDocumento('application/pdf')).toEqual({ formato: 'PDF', vista: 'PDF' });
    expect(formatoDeDocumento('text/csv')).toEqual({ formato: 'CSV', vista: null });
    expect(
      formatoDeDocumento('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
    ).toEqual({ formato: 'Excel', vista: null });
    expect(formatoDeDocumento('application/zip')).toEqual({ formato: 'Otro', vista: null });
  });
});

import { describe, expect, test } from 'vitest';

import { revisarClaveNueva, validarMotivo } from '@/lib/validaciones';

describe('BASE validaciones compartidas', () => {
  test('BASE el motivo de una acción que no se puede deshacer exige un largo mínimo', () => {
    expect(validarMotivo('')).toBe('Indique el motivo.');
    expect(validarMotivo('    ')).toBe('Indique el motivo.');
    expect(validarMotivo('corto')).toBe('El motivo debe tener al menos 10 caracteres.');
    expect(validarMotivo('  Tarjeta extraviada  ')).toBeNull();
    expect(validarMotivo('abc', 3)).toBeNull();
    expect(validarMotivo('x'.repeat(501))).toBe('El motivo puede tener hasta 500 caracteres.');
  });
});

describe('B.5 política de contraseñas', () => {
  const datos = { largoMinimo: 12, correo: 'rendidora@ejemplo.cl', nombre: 'Rendidora de Prueba' };

  test('B.5 la contraseña debe cumplir el largo mínimo del parámetro', () => {
    expect(revisarClaveNueva('once-letras', datos)).toBe(
      'La contraseña debe tener al menos 12 caracteres.',
    );
    expect(revisarClaveNueva('doce-letras!', datos)).toBeNull();
    expect(revisarClaveNueva('doce-letras!', { ...datos, largoMinimo: 16 })).toBe(
      'La contraseña debe tener al menos 16 caracteres.',
    );
    expect(revisarClaveNueva('x'.repeat(129), datos)).toBe(
      'La contraseña puede tener hasta 128 caracteres.',
    );
  });

  test('B.5 la contraseña no puede ser igual al correo ni al nombre', () => {
    const mensaje = 'La contraseña no puede ser igual a su correo ni a su nombre.';
    expect(revisarClaveNueva('Rendidora@Ejemplo.cl', datos)).toBe(mensaje);
    expect(revisarClaveNueva(' rendidora de prueba ', datos)).toBe(mensaje);
  });
});

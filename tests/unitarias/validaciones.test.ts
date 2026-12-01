import { describe, expect, test } from 'vitest';

import { validarMotivo } from '@/lib/validaciones';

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

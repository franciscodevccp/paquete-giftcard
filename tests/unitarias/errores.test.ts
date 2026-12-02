import { describe, expect, test } from 'vitest';

import {
  ErrorDeConflicto,
  ErrorDeNegocio,
  ErrorNoAutenticado,
  ErrorNoEncontrado,
  ErrorSinPermiso,
  generarCodigoDeReferencia,
} from '@/server/errores';

describe('BASE errores tipificados', () => {
  test('BASE el código de referencia es corto, fácil de dictar y distinto en cada error', () => {
    const codigos = Array.from({ length: 200 }, generarCodigoDeReferencia);

    for (const codigo of codigos) expect(codigo).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);
    expect(new Set(codigos).size).toBe(codigos.length);
  });

  test('BASE cada error trae un mensaje para el usuario y cómo queda en la bitácora', () => {
    const sinPermiso = new ErrorSinPermiso('tarjetas.crear');

    expect(sinPermiso).toMatchObject({
      tipo: 'SIN_PERMISO',
      enBitacora: 'DENEGADO',
      mensajeParaUsuario: 'No tiene permiso para esta acción.',
      message: 'Falta el permiso tarjetas.crear',
    });
    expect(new ErrorNoAutenticado()).toMatchObject({
      tipo: 'NO_AUTENTICADO',
      enBitacora: 'DENEGADO',
    });
    expect(new ErrorNoEncontrado('Unidad fuera de alcance')).toMatchObject({
      tipo: 'NO_ENCONTRADO',
      enBitacora: 'DENEGADO',
      mensajeParaUsuario: 'No encontramos lo que busca.',
    });
    expect(new ErrorDeNegocio('El gasto supera el saldo disponible.')).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      enBitacora: 'ERROR',
      mensajeParaUsuario: 'El gasto supera el saldo disponible.',
    });
    expect(new ErrorDeConflicto()).toMatchObject({ tipo: 'CONFLICTO', enBitacora: 'ERROR' });
  });
});

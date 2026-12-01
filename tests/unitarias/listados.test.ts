import { describe, expect, test } from 'vitest';

import {
  calcularPaginacion,
  enlaceDeListado,
  leerParametrosDeListado,
  type ParametrosDeBusqueda,
} from '@/lib/listados';

function leer(parametros: ParametrosDeBusqueda) {
  return leerParametrosDeListado(parametros, {
    ordenes: ['fecha', 'monto'],
    ordenPorDefecto: 'fecha',
    direccionPorDefecto: 'desc',
    filtros: { estado: ['VIGENTE', 'ANULADA'] },
  });
}

const POR_DEFECTO = {
  busqueda: '',
  pagina: 1,
  tamano: 25,
  orden: 'fecha',
  direccion: 'desc',
  filtros: {},
};

describe('BASE parámetros de los listados', () => {
  test('BASE los listados validan página, tamaño, orden y filtros contra una lista cerrada', () => {
    expect(leer({})).toEqual(POR_DEFECTO);
    expect(
      leer({
        q: '  Ñuñoa ',
        pagina: '3',
        tamano: '50',
        orden: 'monto',
        dir: 'asc',
        estado: 'ANULADA',
      }),
    ).toEqual({
      busqueda: 'Ñuñoa',
      pagina: 3,
      tamano: 50,
      orden: 'monto',
      direccion: 'asc',
      filtros: { estado: 'ANULADA' },
    });

    // Lo inválido o lo que no está en la lista vuelve al valor por defecto y no llega a la consulta.
    expect(
      leer({
        pagina: '-2',
        tamano: '1000',
        orden: 'clave; DROP TABLE tarjeta',
        dir: 'arriba',
        estado: 'OTRO',
        desconocido: 'x',
      }),
    ).toEqual(POR_DEFECTO);
    expect(leer({ pagina: '2.5' }).pagina).toBe(1);
    expect(leer({ pagina: ['4', '9'] }).pagina).toBe(4);
    expect(leer({ q: 'x'.repeat(300) }).busqueda).toHaveLength(100);
  });

  test('BASE la paginación calcula el rango y las páginas visibles', () => {
    expect(calcularPaginacion(0, 1, 25)).toEqual({
      total: 0,
      totalDePaginas: 1,
      pagina: 1,
      desde: 0,
      hasta: 0,
      anterior: null,
      siguiente: null,
      paginas: [1],
    });
    expect(calcularPaginacion(260, 5, 25)).toMatchObject({
      totalDePaginas: 11,
      pagina: 5,
      desde: 101,
      hasta: 125,
      anterior: 4,
      siguiente: 6,
      paginas: [1, null, 4, 5, 6, null, 11],
    });
    expect(calcularPaginacion(260, 2, 25).paginas).toEqual([1, 2, 3, null, 11]);
    // Una página más allá del final muestra la última.
    expect(calcularPaginacion(30, 9, 25)).toMatchObject({
      pagina: 2,
      desde: 26,
      hasta: 30,
      siguiente: null,
    });
  });

  test('BASE los enlaces del listado conservan los filtros y quitan los vacíos', () => {
    expect(
      enlaceDeListado('/tarjetas', { q: 'abc', estado: 'VIGENTE', pagina: '3' }, { pagina: null }),
    ).toBe('/tarjetas?q=abc&estado=VIGENTE');
    expect(enlaceDeListado('/tarjetas', {}, { orden: 'monto', dir: 'desc' })).toBe(
      '/tarjetas?orden=monto&dir=desc',
    );
    expect(enlaceDeListado('/tarjetas', { q: '' }, {})).toBe('/tarjetas');
    expect(enlaceDeListado('/tarjetas', { q: 'a b&c' }, {})).toBe('/tarjetas?q=a+b%26c');
  });
});

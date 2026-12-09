import { describe, expect, test, vi } from 'vitest';

import { esEstadoDeCelda, textoDeCelda } from '@/lib/reportes';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import {
  columnasTotalizadas,
  definirReporte,
  ordenarFilas,
  sumarColumnas,
  type DefinicionDeDetalle,
  type DefinicionDeResumen,
  type EntradaDeReporte,
  type FilaDeReporte,
} from '@/server/reportes/definicion';
import {
  configuracionDeParametros,
  diasDelPeriodo,
  filtroDelPeriodo,
  leerParametrosDeReporte,
  periodoInvertido,
} from '@/server/reportes/parametros';

/**
 * Motor de reportes (T9.1: H.8, H.9, H.10): la definición declarativa y sus validaciones, el orden,
 * los totales de todas las páginas (RN-126), el formato de las celdas y los parámetros de la URL,
 * validados contra una lista cerrada (docs/08-seguridad.md, sección 4).
 */

type Fila = {
  id: string;
  unidad: string;
  cantidad: number;
  monto: number;
  ultimaAdquisicion: Date | null;
};

const FILAS: Fila[] = [
  {
    id: 'a',
    unidad: 'Residencia 10',
    cantidad: 3,
    monto: 150_000,
    ultimaAdquisicion: new Date('2026-11-02T00:00:00Z'),
  },
  {
    id: 'b',
    unidad: 'Residencia 9',
    cantidad: 1,
    monto: 40_000,
    ultimaAdquisicion: null,
  },
  {
    id: 'c',
    unidad: 'Ángeles',
    cantidad: 5,
    monto: 250_000,
    ultimaAdquisicion: new Date('2026-10-15T00:00:00Z'),
  },
];

/** Un reporte de resumen de prueba: una fila por unidad, con un filtro propio de lista. */
const RESUMEN: DefinicionDeResumen<Fila, 'estado'> = {
  tipo: 'resumen',
  clave: 'tarjetas-por-unidad',
  titulo: 'Reporte de prueba por unidad',
  descripcion: 'Cantidad y monto de las tarjetas de cada unidad.',
  requisitos: ['H.10'],
  periodo: { referencia: 'la fecha de adquisición', tipo: 'dia' },
  filtros: {
    estado: {
      etiqueta: 'Estado',
      tipo: 'lista',
      valores: ['DISPONIBLE', 'ASIGNADA'],
      opciones: () => Promise.resolve([]),
    },
  },
  columnas: [
    {
      clave: 'unidad',
      titulo: 'Unidad',
      tipo: 'texto',
      valor: (fila) => fila.unidad,
      ordenable: true,
    },
    {
      clave: 'cantidad',
      titulo: 'Cantidad de tarjetas',
      tipo: 'entero',
      valor: (fila) => fila.cantidad,
      ordenable: true,
      totalizar: true,
    },
    {
      clave: 'monto',
      titulo: 'Monto',
      tipo: 'monto',
      valor: (fila) => fila.monto,
      ordenable: true,
      totalizar: true,
    },
    {
      clave: 'ultima',
      titulo: 'Última adquisición',
      tipo: 'dia',
      valor: (fila) => fila.ultimaAdquisicion,
      ordenable: true,
    },
  ],
  ordenPorDefecto: { clave: 'unidad', direccion: 'asc' },
  claveDeFila: (fila) => fila.id,
  resumir: () => Promise.resolve(FILAS),
};

const USUARIO: ContextoDeUsuario = {
  id: 'usuario',
  nombre: 'Usuario de prueba',
  rol: null,
  permisos: new Set(['reportes.ver']),
  alcances: new Map([['reportes.ver', ['/nac/']]]),
};

const ENTRADA: EntradaDeReporte = {
  usuario: USUARIO,
  unidades: {},
  periodo: undefined,
  dias: { desde: null, hasta: null },
  filtros: {},
};

function fila(clave: string, valor: FilaDeReporte['celdas'][string]): FilaDeReporte {
  return { clave, celdas: { valor }, enlaces: {} };
}

function claves(filas: readonly FilaDeReporte[]): string[] {
  return filas.map((una) => una.clave);
}

describe('H.8 H.9 H.10 definición de un reporte', () => {
  test('H.8 un reporte se arma solo con su definición: columnas, filtros, período y orden', () => {
    const reporte = definirReporte(RESUMEN);

    expect(reporte).toMatchObject({
      tipo: 'resumen',
      clave: 'tarjetas-por-unidad',
      titulo: 'Reporte de prueba por unidad',
      requisitos: ['H.10'],
      periodo: { referencia: 'la fecha de adquisición', tipo: 'dia' },
      ordenPorDefecto: { clave: 'unidad', direccion: 'asc' },
    });
    expect(reporte.columnas).toEqual([
      { clave: 'unidad', titulo: 'Unidad', tipo: 'texto', ordenable: true, totalizar: false },
      {
        clave: 'cantidad',
        titulo: 'Cantidad de tarjetas',
        tipo: 'entero',
        ordenable: true,
        totalizar: true,
      },
      { clave: 'monto', titulo: 'Monto', tipo: 'monto', ordenable: true, totalizar: true },
      {
        clave: 'ultima',
        titulo: 'Última adquisición',
        tipo: 'dia',
        ordenable: true,
        totalizar: false,
      },
    ]);
    expect(reporte.filtros.map((filtro) => [filtro.clave, filtro.etiqueta, filtro.tipo])).toEqual([
      ['estado', 'Estado', 'lista'],
    ]);
    expect(columnasTotalizadas(reporte)).toEqual(['cantidad', 'monto']);
  });

  test('H.8 rechaza una definición mal armada al cargarla', () => {
    const [unidad, cantidad, monto] = RESUMEN.columnas;
    if (!unidad || !cantidad || !monto) throw new Error('Faltan columnas de prueba');

    expect(() => definirReporte({ ...RESUMEN, clave: 'Reporte de Prueba' })).toThrow(
      'la clave debe tener solo minúsculas, números y guiones',
    );
    expect(() => definirReporte({ ...RESUMEN, columnas: [] })).toThrow('no tiene columnas');
    expect(() => definirReporte({ ...RESUMEN, columnas: [unidad, cantidad, cantidad] })).toThrow(
      'repite la clave de una columna',
    );
    expect(() => definirReporte({ ...RESUMEN, columnas: [cantidad, monto] })).toThrow(
      'la primera columna nombra la fila y no se totaliza',
    );
    expect(() =>
      definirReporte({
        ...RESUMEN,
        columnas: [unidad, { ...unidad, clave: 'otra', totalizar: true }],
      }),
    ).toThrow('la columna «otra» no es una cantidad ni un monto');
    expect(() =>
      definirReporte({ ...RESUMEN, columnas: [unidad, { ...cantidad, totalizar: false }] }),
    ).toThrow('todo reporte muestra totales (RN-126), y ninguna columna se totaliza');
    expect(() =>
      definirReporte({ ...RESUMEN, ordenPorDefecto: { clave: 'no-existe', direccion: 'asc' } }),
    ).toThrow('el orden por defecto no es una columna ordenable');
    expect(() =>
      definirReporte({
        ...RESUMEN,
        columnas: [{ ...unidad, ordenable: false }, cantidad],
      }),
    ).toThrow('el orden por defecto no es una columna ordenable');
  });

  test('H.9 H.10 un filtro propio no puede llamarse como un parámetro común', () => {
    const lista = RESUMEN.filtros?.estado;
    if (!lista) throw new Error('Falta el filtro de prueba');

    for (const clave of ['region', 'unidad', 'desde', 'hasta', 'orden', 'pagina', 'q']) {
      expect(() =>
        definirReporte<Fila, string>({ ...RESUMEN, filtros: { [clave]: lista } }),
      ).toThrow(`el filtro «${clave}» no puede llamarse así`);
    }
    expect(() => definirReporte<Fila, string>({ ...RESUMEN, filtros: { Estado: lista } })).toThrow(
      'el filtro «Estado» no puede llamarse así',
    );
  });
});

describe('RN-126 resultado de un reporte', () => {
  test('RN-126 un reporte de resumen ordena, pagina y suma los totales de todas las páginas', async () => {
    const reporte = definirReporte(RESUMEN);

    const primera = await reporte.ejecutar(
      ENTRADA,
      { clave: 'monto', direccion: 'desc' },
      { saltar: 0, tomar: 2 },
    );
    expect(claves(primera.filas)).toEqual(['c', 'a']);
    expect(primera.total).toBe(3);
    expect(primera.totales).toEqual({ cantidad: 9, monto: 440_000 });

    const segunda = await reporte.ejecutar(
      ENTRADA,
      { clave: 'monto', direccion: 'desc' },
      { saltar: 2, tomar: 2 },
    );
    expect(claves(segunda.filas)).toEqual(['b']);
    expect(segunda.totales).toEqual({ cantidad: 9, monto: 440_000 });

    // Sin página, todas las filas: así las pedirá la exportación.
    const todas = await reporte.ejecutar(ENTRADA, { clave: 'unidad', direccion: 'asc' }, null);
    expect(claves(todas.filas)).toEqual(['c', 'b', 'a']);
    expect(todas.filas[0]).toEqual({
      clave: 'c',
      celdas: {
        unidad: 'Ángeles',
        cantidad: 5,
        monto: 250_000,
        ultima: new Date('2026-10-15T00:00:00Z'),
      },
      enlaces: {},
    });
  });

  test('RN-126 un reporte de detalle entrega la página de su consulta y exige el total de cada columna', async () => {
    const consultar = vi.fn<DefinicionDeDetalle<Fila>['consultar']>(() =>
      Promise.resolve({
        filas: FILAS.slice(0, 1),
        total: 3,
        totales: { cantidad: 9, monto: 440_000 },
      }),
    );
    const detalle: DefinicionDeDetalle<Fila> = {
      ...RESUMEN,
      tipo: 'detalle',
      filtros: {},
      columnas: RESUMEN.columnas.map((columna) =>
        columna.clave === 'unidad'
          ? { ...columna, enlace: (una: Fila) => `/unidades/${una.id}` }
          : columna,
      ),
      consultar,
    };
    const reporte = definirReporte(detalle);
    const orden = { clave: 'monto', direccion: 'asc' } as const;

    const resultado = await reporte.ejecutar(ENTRADA, orden, { saltar: 0, tomar: 1 });
    expect(consultar).toHaveBeenCalledWith(ENTRADA, orden, { saltar: 0, tomar: 1 });
    expect(resultado).toEqual({
      filas: [
        {
          clave: 'a',
          celdas: {
            unidad: 'Residencia 10',
            cantidad: 3,
            monto: 150_000,
            ultima: new Date('2026-11-02T00:00:00Z'),
          },
          enlaces: { unidad: '/unidades/a' },
        },
      ],
      total: 3,
      totales: { cantidad: 9, monto: 440_000 },
    });

    consultar.mockResolvedValueOnce({ filas: [], total: 0, totales: { cantidad: 0 } });
    await expect(reporte.ejecutar(ENTRADA, orden, null)).rejects.toThrow(
      'La consulta del reporte «tarjetas-por-unidad» no devolvió el total de «monto».',
    );
  });

  test('RN-126 ordena números, fechas, estados y textos como en un diccionario, con las celdas vacías al final', () => {
    const textos = [
      fila('diez', 'Residencia 10'),
      fila('nueve', 'Residencia 9'),
      fila('angol', 'Angol'),
      fila('angeles', 'Ángeles'),
      fila('vacia', null),
    ];
    expect(claves(ordenarFilas(textos, { clave: 'valor', direccion: 'asc' }))).toEqual([
      'angeles',
      'angol',
      'nueve',
      'diez',
      'vacia',
    ]);
    expect(claves(ordenarFilas(textos, { clave: 'valor', direccion: 'desc' }))).toEqual([
      'diez',
      'nueve',
      'angol',
      'angeles',
      'vacia',
    ]);

    const numeros = [fila('a', 20), fila('b', null), fila('c', 3), fila('d', 100), fila('e', 3)];
    expect(claves(ordenarFilas(numeros, { clave: 'valor', direccion: 'asc' }))).toEqual([
      'c',
      'e',
      'a',
      'd',
      'b',
    ]);
    // Las filas iguales conservan el orden en que llegaron, también al invertir el orden.
    expect(claves(ordenarFilas(numeros, { clave: 'valor', direccion: 'desc' }))).toEqual([
      'd',
      'a',
      'c',
      'e',
      'b',
    ]);

    const fechas = [
      fila('nov', new Date('2026-11-01T00:00:00Z')),
      fila('ene', new Date('2026-01-01T00:00:00Z')),
    ];
    expect(claves(ordenarFilas(fechas, { clave: 'valor', direccion: 'asc' }))).toEqual([
      'ene',
      'nov',
    ]);

    const estados = [
      fila('vencida', { etiqueta: 'Vencida', tono: 'peligro' }),
      fila('asignada', { etiqueta: 'Asignada', tono: 'informacion' }),
    ];
    expect(claves(ordenarFilas(estados, { clave: 'valor', direccion: 'asc' }))).toEqual([
      'asignada',
      'vencida',
    ]);
  });

  test('RN-126 la fila de totales suma solo cantidades y montos, sin las celdas vacías', () => {
    const filas: FilaDeReporte[] = [
      { clave: 'a', celdas: { cantidad: 2, monto: 1_500 }, enlaces: {} },
      { clave: 'b', celdas: { cantidad: null, monto: 2_500 }, enlaces: {} },
    ];
    expect(sumarColumnas(filas, ['cantidad', 'monto'])).toEqual({ cantidad: 2, monto: 4_000 });
    expect(sumarColumnas([], ['cantidad', 'monto'])).toEqual({ cantidad: 0, monto: 0 });
  });

  test('RN-126 cada celda usa el formato común de su tipo: montos, cantidades, fechas y estados', () => {
    expect(textoDeCelda('monto', 1_234_567)).toBe('$1.234.567');
    expect(textoDeCelda('entero', 1_234)).toBe('1.234');
    expect(textoDeCelda('dia', new Date('2026-12-07T00:00:00Z'))).toBe('07-12-2026');
    // Un instante se muestra en hora de Chile: en diciembre, tres horas menos que en UTC.
    expect(textoDeCelda('fechaHora', new Date('2026-12-07T02:30:00Z'))).toBe('06-12-2026 23:30');
    expect(textoDeCelda('estado', { etiqueta: 'Disponible', tono: 'exito' })).toBe('Disponible');
    expect(textoDeCelda('texto', 'GC-0001')).toBe('GC-0001');
    expect(textoDeCelda('monto', null)).toBe(null);
    expect(esEstadoDeCelda({ etiqueta: 'Disponible', tono: 'exito' })).toBe(true);
    expect(esEstadoDeCelda(new Date())).toBe(false);
    expect(esEstadoDeCelda('Disponible')).toBe(false);
    expect(esEstadoDeCelda(null)).toBe(false);
  });
});

describe('H.8 H.9 H.10 parámetros de un reporte', () => {
  const reporte = definirReporte(RESUMEN);
  const UNIDAD = '0192f7a1-7c3e-7b2a-9c11-3f5d2e8a4b60';

  test('H.8 H.9 H.10 todos los reportes tienen período, región y unidad, más sus filtros propios', () => {
    expect(configuracionDeParametros(reporte)).toEqual({
      ordenes: ['unidad', 'cantidad', 'monto', 'ultima'],
      ordenPorDefecto: 'unidad',
      direccionPorDefecto: 'asc',
      filtros: {
        desde: 'dia',
        hasta: 'dia',
        region: expect.arrayContaining(['08', '13']) as unknown,
        unidad: 'identificador',
        estado: ['DISPONIBLE', 'ASIGNADA'],
      },
    });
  });

  test('H.8 H.9 H.10 lee los parámetros válidos de la URL', () => {
    expect(
      leerParametrosDeReporte(
        {
          desde: '2026-11-01',
          hasta: '2026-11-30',
          region: '08',
          unidad: UNIDAD,
          estado: 'ASIGNADA',
          orden: 'monto',
          dir: 'desc',
          pagina: '2',
          tamano: '10',
        },
        reporte,
      ),
    ).toEqual({
      busqueda: '',
      pagina: 2,
      tamano: 10,
      orden: 'monto',
      direccion: 'desc',
      filtros: {
        desde: '2026-11-01',
        hasta: '2026-11-30',
        region: '08',
        unidad: UNIDAD,
        estado: 'ASIGNADA',
      },
    });
  });

  test('H.8 H.9 H.10 descarta lo desconocido o inválido antes de llegar a la consulta', () => {
    expect(
      leerParametrosDeReporte(
        {
          desde: '2026-02-30',
          hasta: '30-11-2026',
          region: '99',
          unidad: "1' OR '1'='1",
          estado: 'CERRADA',
          otro: 'x',
          orden: 'id',
          dir: 'arriba',
          pagina: '-1',
          tamano: '1000',
        },
        reporte,
      ),
    ).toEqual({
      busqueda: '',
      pagina: 1,
      tamano: 25,
      orden: 'unidad',
      direccion: 'asc',
      filtros: {},
    });
  });

  test('H.8 el período invertido se detecta, y el período elegido se aplica con los dos días incluidos', () => {
    expect(periodoInvertido({ desde: '2026-12-02', hasta: '2026-12-01' })).toBe(true);
    expect(periodoInvertido({ desde: '2026-12-01', hasta: '2026-12-01' })).toBe(false);
    expect(periodoInvertido({ desde: '2026-12-02' })).toBe(false);

    // Una fecha sin hora se compara con el día mismo.
    expect(filtroDelPeriodo('dia', '2026-12-01', '2026-12-31')).toEqual({
      gte: new Date('2026-12-01T00:00:00Z'),
      lte: new Date('2026-12-31T00:00:00Z'),
    });
    expect(filtroDelPeriodo('dia', undefined, '2026-12-31')).toEqual({
      lte: new Date('2026-12-31T00:00:00Z'),
    });
    // Un instante, con el día de Chile: en diciembre empieza a las 03:00 UTC.
    expect(filtroDelPeriodo('instante', '2026-12-01', '2026-12-01')).toEqual({
      gte: new Date('2026-12-01T03:00:00Z'),
      lt: new Date('2026-12-02T03:00:00Z'),
    });
    // En julio, Chile continental está en UTC−4.
    expect(filtroDelPeriodo('instante', '2026-07-01')).toEqual({
      gte: new Date('2026-07-01T04:00:00Z'),
    });
    expect(filtroDelPeriodo('dia')).toBe(undefined);
    expect(filtroDelPeriodo('instante')).toBe(undefined);

    expect(diasDelPeriodo('2026-01-15', '2026-03-31')).toEqual({
      desde: { anio: 2026, mes: 1, dia: 15 },
      hasta: { anio: 2026, mes: 3, dia: 31 },
    });
    expect(diasDelPeriodo()).toEqual({ desde: null, hasta: null });
  });
});

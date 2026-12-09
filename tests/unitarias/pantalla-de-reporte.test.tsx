import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';

import { PantallaDeReporte } from '@/components/reportes/pantalla-de-reporte';
import type { ConsultaDeReporte, OpcionesDeReporte } from '@/server/consultas/reportes';
import { definirReporte } from '@/server/reportes/definicion';
import type { ParametrosDeReporte } from '@/server/reportes/parametros';

/**
 * Estructura común de las pantallas de reporte (T9.1: H.8, H.9, H.10): el título, el panel de
 * parámetros con el período, la región y la unidad más los filtros propios, y la tabla con la fila
 * de totales (RN-126). Se arma solo con la definición del reporte.
 */

type Fila = {
  id: string;
  identificador: string;
  estado: { etiqueta: string; tono: 'exito' | 'informacion' };
  monto: number;
  adquisicion: Date;
  responsable: string | null;
};

const REPORTE = definirReporte<Fila, 'proveedor'>({
  tipo: 'detalle',
  clave: 'reporte-de-prueba',
  titulo: 'Reporte de prueba',
  descripcion: 'Las tarjetas de prueba, con su estado y su monto.',
  requisitos: ['H.8'],
  periodo: { referencia: 'la fecha de adquisición', tipo: 'dia' },
  filtros: {
    proveedor: { etiqueta: 'Proveedor', tipo: 'registro', opciones: () => Promise.resolve([]) },
  },
  columnas: [
    {
      clave: 'identificador',
      titulo: 'Identificador',
      tipo: 'texto',
      valor: (fila) => fila.identificador,
      enlace: (fila) => `/tarjetas/${fila.id}`,
      ordenable: true,
    },
    { clave: 'estado', titulo: 'Estado', tipo: 'estado', valor: (fila) => fila.estado },
    {
      clave: 'responsable',
      titulo: 'Responsable',
      tipo: 'texto',
      valor: (fila) => fila.responsable,
    },
    {
      clave: 'monto',
      titulo: 'Monto asignado',
      tipo: 'monto',
      valor: (fila) => fila.monto,
      ordenable: true,
      totalizar: true,
    },
    {
      clave: 'adquisicion',
      titulo: 'Fecha de adquisición',
      tipo: 'dia',
      valor: (fila) => fila.adquisicion,
      ordenable: true,
    },
  ],
  ordenPorDefecto: { clave: 'adquisicion', direccion: 'desc' },
  claveDeFila: (fila) => fila.id,
  consultar: () => Promise.resolve({ filas: [], total: 0, totales: { monto: 0 } }),
});

const PARAMETROS: ParametrosDeReporte = {
  busqueda: '',
  pagina: 1,
  tamano: 25,
  orden: 'adquisicion',
  direccion: 'desc',
  filtros: {},
};

const OPCIONES: OpcionesDeReporte = {
  regiones: [{ valor: '08', etiqueta: 'Región del Biobío' }],
  unidades: [{ valor: 'u-1', etiqueta: 'R08 · Dirección Regional del Biobío' }],
  propias: { proveedor: [{ valor: 'p-1', etiqueta: 'SurCard' }] },
};

const CONSULTA: ConsultaDeReporte = {
  periodoInvertido: false,
  resultado: {
    filas: [
      {
        clave: 't-1',
        celdas: {
          identificador: 'GC-PRUEBA-0001',
          estado: { etiqueta: 'Disponible', tono: 'exito' },
          responsable: null,
          monto: 150_000,
          adquisicion: new Date('2026-11-25T00:00:00Z'),
        },
        enlaces: { identificador: '/tarjetas/t-1' },
      },
    ],
    total: 30,
    totales: { monto: 4_400_000 },
  },
};

function pantalla(
  cambios: { consulta?: ConsultaDeReporte; parametros?: ParametrosDeReporte } = {},
  acciones?: React.ReactNode,
) {
  const parametros = cambios.parametros ?? PARAMETROS;
  return renderToStaticMarkup(
    <NuqsTestingAdapter>
      <PantallaDeReporte
        reporte={REPORTE}
        parametros={parametros}
        busqueda={{}}
        consulta={cambios.consulta ?? CONSULTA}
        opciones={OPCIONES}
        acciones={acciones}
      />
    </NuqsTestingAdapter>,
  );
}

/** El contenido de un elemento, sin etiquetas, para buscar textos que cruzan varias. */
function texto(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}

describe('H.8 H.9 H.10 pantalla de reporte', () => {
  test('H.8 muestra el título de las bases, la descripción, el panel de parámetros y el regreso al índice', () => {
    const html = pantalla();

    expect(html).toMatch(/<a [^>]*href="\/reportes"[^>]*>.*Reportes<\/a>/);
    expect(html).toContain('<h1 class="text-2xl font-semibold">Reporte de prueba</h1>');
    expect(html).toContain('Las tarjetas de prueba, con su estado y su monto.');
    expect(html).toContain('aria-labelledby="parametros-reporte-de-prueba"');
    expect(html).toContain('id="parametros-reporte-de-prueba"');
    expect(texto(html)).toContain(
      'El período se aplica a la fecha de adquisición. La unidad incluye las que dependen de ella. Los totales suman todas las páginas.',
    );
  });

  test('H.8 H.9 H.10 el panel tiene el período, la región y la unidad, y los filtros propios, sin búsqueda', () => {
    const html = pantalla();
    const etiquetas = [...html.matchAll(/<label[^>]*>([^<]+)<\/label>/g)].map(
      ([, etiqueta]) => etiqueta,
    );

    expect(etiquetas).toEqual(['Desde', 'Hasta', 'Región', 'Unidad', 'Proveedor']);
    expect(html.match(/type="date"/g)).toHaveLength(2);
    expect(html).not.toContain('type="search"');
  });

  test('RN-126 la tabla muestra cada celda con su formato y la fila de totales de todas las páginas', () => {
    const html = pantalla();

    expect(html).toContain('aria-label="Reporte de prueba"');
    expect(html).toContain('30 resultados · del 1 al 25');
    expect(html).toContain('href="/tarjetas/t-1"');
    expect(html).toContain('GC-PRUEBA-0001');
    expect(html).toContain('data-tono="exito"');
    expect(html).toContain('>Disponible<');
    expect(html).toContain('$150.000');
    expect(html).toContain('25-11-2026');
    // Una celda sin dato muestra una raya.
    expect(html).toContain('<span class="text-muted-foreground">—</span>');
    // Las columnas ordenables llevan su enlace, que vuelve a la primera página.
    expect(html).toContain('href="/reportes/reporte-de-prueba?orden=monto&amp;dir=asc"');
    expect(html).toContain('aria-sort="descending"');

    const pie = /<tfoot[^>]*>(.*)<\/tfoot>/.exec(html)?.[1] ?? '';
    expect(texto(pie).trim()).toBe('Total $4.400.000');
    // El total queda bajo su columna, alineado a la derecha.
    const celdas = [...pie.matchAll(/<td[^>]*>(.*?)<\/td>/g)].map(([, contenido]) => contenido);
    expect(celdas).toEqual(['Total', '', '', '$4.400.000', '']);
    expect(pie).toContain('text-right tabular-nums');
  });

  test('H.8 un período invertido explica qué corregir, sin tabla', () => {
    const html = pantalla({
      consulta: {
        periodoInvertido: true,
        resultado: { filas: [], total: 0, totales: { monto: 0 } },
      },
      parametros: { ...PARAMETROS, filtros: { desde: '2026-12-02', hasta: '2026-12-01' } },
    });

    expect(html).toContain('El período no es válido');
    expect(html).toContain(
      'La fecha «Desde» es posterior a la fecha «Hasta». Corrija el período para ver el reporte.',
    );
    expect(html).not.toContain('<table');
  });

  test('H.9 H.10 sin resultados muestra el estado vacío según los parámetros', () => {
    const vacia: ConsultaDeReporte = {
      periodoInvertido: false,
      resultado: { filas: [], total: 0, totales: { monto: 0 } },
    };

    const conParametros = pantalla({
      consulta: vacia,
      parametros: { ...PARAMETROS, filtros: { region: '08' } },
    });
    expect(conParametros).toContain('No hay resultados con estos parámetros');
    expect(conParametros).toContain('Cambie el período, la región, la unidad u otro parámetro.');

    const sinParametros = pantalla({ consulta: vacia });
    expect(sinParametros).toContain('No hay resultados');
    expect(sinParametros).toContain(
      'Todavía no hay datos para este reporte en las unidades a su cargo.',
    );
  });

  test('H.8 la cabecera muestra los botones que recibe, como los de exportación', () => {
    const html = pantalla({}, <button type="button">Exportar a Excel</button>);

    expect(html).toContain('<button type="button">Exportar a Excel</button>');
  });
});

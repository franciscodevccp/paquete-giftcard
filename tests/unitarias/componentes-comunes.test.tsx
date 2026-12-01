import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';

import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { codigoDeReferencia, ContenidoDeError } from '@/components/estructura/contenido-de-error';
import { formatearMonto } from '@/lib/formato';

type Fila = { id: string; nombre: string; monto: number };

const COLUMNAS: ColumnaDeTabla<Fila, 'nombre'>[] = [
  { clave: 'nombre', titulo: 'Nombre', celda: (fila) => fila.nombre, orden: 'nombre' },
  {
    clave: 'monto',
    titulo: 'Monto',
    celda: (fila) => formatearMonto(fila.monto),
    alineacion: 'derecha',
  },
];

function tabla(total: number, filas: Fila[]) {
  return renderToStaticMarkup(
    <TablaPaginada
      titulo="Tarjetas"
      ruta="/tarjetas"
      columnas={COLUMNAS}
      filas={filas}
      claveDeFila={(fila) => fila.id}
      total={total}
      parametros={{
        busqueda: '',
        pagina: 2,
        tamano: 25,
        orden: 'nombre',
        direccion: 'asc',
        filtros: {},
      }}
      busqueda={{ estado: 'VIGENTE', pagina: '2' }}
      vacio={{
        titulo: 'No hay tarjetas',
        descripcion: 'Registre una tarjeta o cambie los filtros.',
      }}
    />,
  );
}

describe('BASE componentes comunes', () => {
  test('BASE la etiqueta de estado muestra el texto y el color', () => {
    const html = renderToStaticMarkup(<EtiquetaEstado etiqueta="Aprobada" tono="exito" />);

    expect(html).toContain('>Aprobada<');
    expect(html).toContain('data-tono="exito"');
    expect(html).toContain('bg-emerald-50');
  });

  test('BASE la tabla paginada muestra el contador, el orden y la paginación en la URL', () => {
    const html = tabla(60, [{ id: 'a', nombre: 'Tarjeta 26', monto: 150_000 }]);

    expect(html).toContain('60 resultados · del 26 al 50');
    expect(html).toContain('$150.000');
    expect(html).toContain('aria-sort="ascending"');
    // Ordenar invierte la dirección y vuelve a la primera página, sin perder el filtro.
    expect(html).toContain('href="/tarjetas?estado=VIGENTE&amp;orden=nombre&amp;dir=desc"');
    // La página 1 no lleva parámetro; las demás sí.
    expect(html).toContain('href="/tarjetas?estado=VIGENTE"');
    expect(html).toContain('href="/tarjetas?estado=VIGENTE&amp;pagina=3"');
    // En pantallas angostas, la primera columna queda fija.
    expect(html).toContain('sticky left-0');
  });

  test('BASE la tabla paginada sin resultados muestra el estado vacío', () => {
    const html = tabla(0, []);

    expect(html).toContain('No hay tarjetas');
    expect(html).toContain('Registre una tarjeta o cambie los filtros.');
    expect(html).not.toContain('<table');
  });

  test('BASE la página de error muestra el código de referencia y «Reintentar», sin detalles técnicos', () => {
    const error = Object.assign(new Error('fallo en la consulta: clave=secreta'), {
      digest: '3456789012',
    });
    const html = renderToStaticMarkup(<ContenidoDeError error={error} retry={() => undefined} />);

    expect(html).toContain('Ocurrió un error inesperado');
    expect(html).toContain('Código de referencia');
    expect(html).toContain('3456789012');
    expect(html).toContain('Reintentar');
    expect(html).not.toContain('secreta');
    expect(codigoDeReferencia(new Error('sin código'))).toBeNull();
    expect(codigoDeReferencia('texto lanzado')).toBeNull();
  });
});

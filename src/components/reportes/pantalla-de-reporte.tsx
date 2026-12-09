import Link from 'next/link';
import type { ReactNode } from 'react';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { FiltrosDeListado, type FiltroDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import type { ParametrosDeBusqueda } from '@/lib/listados';
import { esColumnaNumerica, esEstadoDeCelda, textoDeCelda } from '@/lib/reportes';
import type { ConsultaDeReporte, OpcionesDeReporte } from '@/server/consultas/reportes';
import type { ColumnaDelReporte, FilaDeReporte, Reporte } from '@/server/reportes/definicion';
import type { ParametrosDeReporte } from '@/server/reportes/parametros';

const SIN_DATO = <span className="text-muted-foreground">—</span>;

/** Una celda con el formato de su tipo: un estado con su etiqueta, y un enlace si lleva a una ficha. */
function celdaDeReporte(columna: ColumnaDelReporte, fila: FilaDeReporte): ReactNode {
  const valor = fila.celdas[columna.clave] ?? null;
  if (valor === null) return SIN_DATO;
  if (esEstadoDeCelda(valor)) return <EtiquetaEstado etiqueta={valor.etiqueta} tono={valor.tono} />;
  const texto = textoDeCelda(columna.tipo, valor);
  const enlace = fila.enlaces[columna.clave];
  const contenido = enlace ? (
    <Link href={enlace} className="hover:underline">
      {texto}
    </Link>
  ) : (
    texto
  );
  if (columna.tipo !== 'texto') return contenido;
  // Un texto largo, como un identificador de 50 caracteres o el nombre de una unidad, se parte.
  return (
    <span className="block max-w-64 min-w-32 whitespace-normal [overflow-wrap:anywhere]">
      {contenido}
    </span>
  );
}

type Propiedades = {
  reporte: Pick<Reporte, 'clave' | 'titulo' | 'descripcion' | 'periodo' | 'filtros' | 'columnas'>;
  parametros: ParametrosDeReporte;
  /** Parámetros de búsqueda de la página, para conservarlos en los enlaces. */
  busqueda: ParametrosDeBusqueda;
  consulta: ConsultaDeReporte;
  opciones: OpcionesDeReporte;
  /** Botones de la cabecera, como «Exportar a Excel» y «Exportar a PDF». */
  acciones?: ReactNode;
};

/**
 * Estructura común de las pantallas de reporte (T9.1; docs/06-modulos-y-pantallas.md, «10.
 * Reportes»): el título con el nombre de las bases, el panel de parámetros con el período, la región
 * y la unidad (H.8, H.9, H.10) más los filtros propios del reporte, y la tabla de resultados con la
 * fila de totales de todas las páginas (RN-126). Todo va en la URL, y el servidor lo valida.
 */
export function PantallaDeReporte({
  reporte,
  parametros,
  busqueda,
  consulta,
  opciones,
  acciones,
}: Propiedades) {
  const ruta = `/reportes/${reporte.clave}`;
  const { resultado } = consulta;

  const columnas: ColumnaDeTabla<FilaDeReporte, string>[] = reporte.columnas.map((columna) => ({
    clave: columna.clave,
    titulo: columna.titulo,
    ...(columna.ordenable ? { orden: columna.clave } : {}),
    alineacion: esColumnaNumerica(columna.tipo) ? 'derecha' : 'izquierda',
    celda: (fila) => celdaDeReporte(columna, fila),
  }));

  const filtros: FiltroDeListado[] = [
    { clave: 'desde', etiqueta: 'Desde', tipo: 'dia' },
    { clave: 'hasta', etiqueta: 'Hasta', tipo: 'dia' },
    { clave: 'region', etiqueta: 'Región', opciones: opciones.regiones },
    { clave: 'unidad', etiqueta: 'Unidad', opciones: opciones.unidades },
    ...reporte.filtros.map((filtro): FiltroDeListado =>
      filtro.tipo === 'texto'
        ? { clave: filtro.clave, etiqueta: filtro.etiqueta, tipo: 'texto' }
        : {
            clave: filtro.clave,
            etiqueta: filtro.etiqueta,
            opciones: opciones.propias[filtro.clave] ?? [],
          },
    ),
  ];

  const pie = {
    titulo: 'Total',
    celdas: Object.fromEntries(
      reporte.columnas
        .filter((columna) => columna.totalizar)
        .map((columna) => [
          columna.clave,
          textoDeCelda(columna.tipo, resultado.totales[columna.clave] ?? 0),
        ]),
    ),
  };

  const conParametros = Object.keys(parametros.filtros).length > 0;
  const vacio = consulta.periodoInvertido
    ? {
        titulo: 'El período no es válido',
        descripcion:
          'La fecha «Desde» es posterior a la fecha «Hasta». Corrija el período para ver el reporte.',
      }
    : conParametros
      ? {
          titulo: 'No hay resultados con estos parámetros',
          descripcion: 'Cambie el período, la región, la unidad u otro parámetro.',
        }
      : {
          titulo: 'No hay resultados',
          descripcion: 'Todavía no hay datos para este reporte en las unidades a su cargo.',
        };

  const idDelPanel = `parametros-${reporte.clave}`;

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/reportes">Reportes</EnlaceDeRegreso>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">{reporte.titulo}</h1>
          <p className="max-w-2xl text-muted-foreground">{reporte.descripcion}</p>
        </div>
        {acciones && <div className="flex flex-wrap gap-2">{acciones}</div>}
      </div>

      <section aria-labelledby={idDelPanel} className="space-y-3 rounded-lg border p-4">
        <div className="space-y-1">
          <h2 id={idDelPanel} className="text-base font-semibold">
            Parámetros
          </h2>
          <p className="text-sm text-muted-foreground">
            El período se aplica a {reporte.periodo.referencia}. La unidad incluye las que dependen
            de ella. Los totales suman todas las páginas.
          </p>
        </div>
        <FiltrosDeListado conBusqueda={false} filtros={filtros} />
      </section>

      <TablaPaginada
        titulo={reporte.titulo}
        ruta={ruta}
        columnas={columnas}
        filas={resultado.filas}
        claveDeFila={(fila) => fila.clave}
        total={resultado.total}
        parametros={parametros}
        busqueda={busqueda}
        vacio={vacio}
        pie={pie}
      />
    </div>
  );
}

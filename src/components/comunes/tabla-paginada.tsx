import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatearEntero } from '@/lib/formato';
import {
  calcularPaginacion,
  enlaceDeListado,
  type Paginacion,
  type ParametrosDeBusqueda,
  type ParametrosDeListado,
} from '@/lib/listados';
import { cn } from '@/lib/utils';

import { EstadoVacio } from './estado-vacio';

/** Enlace a una página del listado, con los demás parámetros de la URL. */
export function enlaceDePaginaDe(ruta: string, busqueda: ParametrosDeBusqueda) {
  return (pagina: number) =>
    enlaceDeListado(ruta, busqueda, { pagina: pagina === 1 ? null : pagina });
}

/** «12 resultados · del 1 al 10». */
export function ContadorDeResultados({ paginacion }: { paginacion: Paginacion }) {
  return (
    <p className="text-sm text-muted-foreground">
      {paginacion.total === 1 ? '1 resultado' : `${formatearEntero(paginacion.total)} resultados`}
      {paginacion.totalDePaginas > 1 &&
        ` · del ${formatearEntero(paginacion.desde)} al ${formatearEntero(paginacion.hasta)}`}
    </p>
  );
}

/**
 * Paginación de un listado, en la URL. La usan la tabla paginada y los listados que no son una
 * tabla, como la línea de tiempo de la trazabilidad.
 */
export function PaginadorDeListado({
  paginacion,
  enlaceDePagina,
}: {
  paginacion: Paginacion;
  enlaceDePagina: (pagina: number) => string;
}) {
  if (paginacion.totalDePaginas <= 1) return null;
  return (
    <Pagination>
      <PaginationContent>
        {paginacion.anterior !== null && (
          <PaginationItem>
            <PaginationPrevious href={enlaceDePagina(paginacion.anterior)} />
          </PaginationItem>
        )}
        {/* En pantallas angostas, solo «Página N de M»; en las anchas, los números. */}
        <PaginationItem className="px-2 text-sm sm:hidden">
          Página {paginacion.pagina} de {paginacion.totalDePaginas}
        </PaginationItem>
        {paginacion.paginas.map((pagina, indice) => (
          <PaginationItem key={pagina ?? `salto-${indice}`} className="hidden sm:list-item">
            {pagina === null ? (
              <PaginationEllipsis />
            ) : (
              <PaginationLink
                href={enlaceDePagina(pagina)}
                isActive={pagina === paginacion.pagina}
                aria-label={`Página ${pagina}`}
              >
                {pagina}
              </PaginationLink>
            )}
          </PaginationItem>
        ))}
        {paginacion.siguiente !== null && (
          <PaginationItem>
            <PaginationNext href={enlaceDePagina(paginacion.siguiente)} />
          </PaginationItem>
        )}
      </PaginationContent>
    </Pagination>
  );
}

export type ColumnaDeTabla<T, O extends string> = {
  clave: string;
  titulo: string;
  celda: (fila: T) => ReactNode;
  /** Si la columna se puede ordenar, el orden permitido que le corresponde en el listado. */
  orden?: O;
  alineacion?: 'izquierda' | 'derecha';
};

type Propiedades<T, O extends string> = {
  /** Nombre del listado, para los lectores de pantalla. */
  titulo: string;
  /** Ruta de la página del listado, para armar los enlaces. */
  ruta: string;
  columnas: readonly ColumnaDeTabla<T, O>[];
  filas: readonly T[];
  claveDeFila: (fila: T) => string;
  total: number;
  parametros: ParametrosDeListado<O, string>;
  /** Parámetros de búsqueda de la página, para conservar los filtros en los enlaces. */
  busqueda: ParametrosDeBusqueda;
  vacio: { titulo: string; descripcion: string };
  /**
   * Fila de totales al pie, de todas las páginas, como la de los reportes (RN-126): su título va en
   * la primera columna, y cada total en la columna de su clave.
   */
  pie?: { titulo: string; celdas: Readonly<Partial<Record<string, ReactNode>>> };
};

/**
 * Tabla paginada en el servidor (docs/06-modulos-y-pantallas.md, regla 3): contador de resultados,
 * orden por columna, paginación y estado vacío, todo en la URL. En pantallas angostas la tabla se
 * desplaza de lado con la primera columna fija (O.7). Se usa solo desde Server Components.
 */
export function TablaPaginada<T, O extends string>({
  titulo,
  ruta,
  columnas,
  filas,
  claveDeFila,
  total,
  parametros,
  busqueda,
  vacio,
  pie,
}: Propiedades<T, O>) {
  if (total === 0) return <EstadoVacio titulo={vacio.titulo} descripcion={vacio.descripcion} />;

  const paginacion = calcularPaginacion(total, parametros.pagina, parametros.tamano);
  const enlace = (cambios: Record<string, string | number | null>) =>
    enlaceDeListado(ruta, busqueda, cambios);
  const enlaceDePagina = enlaceDePaginaDe(ruta, busqueda);

  return (
    <div className="flex flex-col gap-3">
      <ContadorDeResultados paginacion={paginacion} />

      <div className="rounded-lg border">
        <Table aria-label={titulo}>
          <TableHeader>
            <TableRow>
              {columnas.map((columna, indice) => {
                const ordenada = columna.orden !== undefined && columna.orden === parametros.orden;
                const direccion = ordenada ? parametros.direccion : undefined;
                return (
                  <TableHead
                    key={columna.clave}
                    aria-sort={
                      direccion === 'asc'
                        ? 'ascending'
                        : direccion === 'desc'
                          ? 'descending'
                          : undefined
                    }
                    className={cn(
                      indice === 0 && 'sticky left-0 z-10 bg-background',
                      columna.alineacion === 'derecha' && 'text-right',
                    )}
                  >
                    {columna.orden === undefined ? (
                      columna.titulo
                    ) : (
                      <Link
                        href={enlace({
                          orden: columna.orden,
                          dir: direccion === 'asc' ? 'desc' : 'asc',
                          pagina: null,
                        })}
                        className="inline-flex min-h-11 items-center gap-1 hover:underline md:min-h-0"
                      >
                        {columna.titulo}
                        {direccion === 'asc' ? (
                          <ArrowUp className="size-3.5" aria-hidden />
                        ) : direccion === 'desc' ? (
                          <ArrowDown className="size-3.5" aria-hidden />
                        ) : (
                          <ArrowUpDown className="size-3.5 text-muted-foreground" aria-hidden />
                        )}
                      </Link>
                    )}
                  </TableHead>
                );
              })}
            </TableRow>
          </TableHeader>
          <TableBody>
            {filas.map((fila) => (
              <TableRow key={claveDeFila(fila)}>
                {columnas.map((columna, indice) => (
                  <TableCell
                    key={columna.clave}
                    className={cn(
                      indice === 0 && 'sticky left-0 bg-background font-medium',
                      columna.alineacion === 'derecha' && 'text-right tabular-nums',
                    )}
                  >
                    {columna.celda(fila)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
          {pie && (
            <TableFooter>
              <TableRow>
                {columnas.map((columna, indice) => (
                  <TableCell
                    key={columna.clave}
                    className={cn(
                      indice === 0 && 'sticky left-0 bg-muted',
                      columna.alineacion === 'derecha' && 'text-right tabular-nums',
                    )}
                  >
                    {indice === 0 ? pie.titulo : (pie.celdas[columna.clave] ?? null)}
                  </TableCell>
                ))}
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>

      <PaginadorDeListado paginacion={paginacion} enlaceDePagina={enlaceDePagina} />
    </div>
  );
}

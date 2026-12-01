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
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatearEntero } from '@/lib/formato';
import {
  calcularPaginacion,
  enlaceDeListado,
  type ParametrosDeBusqueda,
  type ParametrosDeListado,
} from '@/lib/listados';
import { cn } from '@/lib/utils';

import { EstadoVacio } from './estado-vacio';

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
}: Propiedades<T, O>) {
  if (total === 0) return <EstadoVacio titulo={vacio.titulo} descripcion={vacio.descripcion} />;

  const paginacion = calcularPaginacion(total, parametros.pagina, parametros.tamano);
  const enlace = (cambios: Record<string, string | number | null>) =>
    enlaceDeListado(ruta, busqueda, cambios);
  const enlaceDePagina = (pagina: number) => enlace({ pagina: pagina === 1 ? null : pagina });

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        {total === 1 ? '1 resultado' : `${formatearEntero(total)} resultados`}
        {paginacion.totalDePaginas > 1 &&
          ` · del ${formatearEntero(paginacion.desde)} al ${formatearEntero(paginacion.hasta)}`}
      </p>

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
        </Table>
      </div>

      {paginacion.totalDePaginas > 1 && (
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
      )}
    </div>
  );
}

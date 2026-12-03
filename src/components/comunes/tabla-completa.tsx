import type { ReactNode } from 'react';

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';

export type ColumnaDeTablaCompleta<T> = {
  clave: string;
  titulo: string;
  celda: (fila: T) => ReactNode;
  alineacion?: 'izquierda' | 'derecha';
  /** Ancho de la columna, por ejemplo `md:w-48`: así las tablas de una misma página se alinean. */
  ancho?: string;
};

/**
 * Tabla de una lista cerrada que define el código, como los estados o los parámetros: se muestra
 * completa, sin búsqueda ni paginación (docs/06-modulos-y-pantallas.md, regla 3). Como la tabla
 * paginada, en pantallas angostas se desplaza de lado con la primera columna fija (O.7). Las celdas
 * no parten el texto: una columna de texto largo lo hace con `whitespace-normal`. Se usa solo desde
 * Server Components.
 */
export function TablaCompleta<T>({
  titulo,
  columnas,
  filas,
  claveDeFila,
}: {
  /** Nombre de la tabla, para los lectores de pantalla. */
  titulo: string;
  columnas: readonly ColumnaDeTablaCompleta<T>[];
  filas: readonly T[];
  claveDeFila: (fila: T) => string;
}) {
  return (
    <div className="rounded-lg border">
      <Table aria-label={titulo}>
        <TableHeader>
          <TableRow>
            {columnas.map((columna, indice) => (
              <TableHead
                key={columna.clave}
                className={cn(
                  indice === 0 && 'sticky left-0 z-10 bg-background',
                  columna.alineacion === 'derecha' && 'text-right',
                  columna.ancho,
                )}
              >
                {columna.titulo}
              </TableHead>
            ))}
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
  );
}

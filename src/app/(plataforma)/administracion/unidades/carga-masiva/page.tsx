import type { Metadata } from 'next';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { CargaDeUnidades } from '@/components/unidades/carga-de-unidades';
import { formatearEntero } from '@/lib/formato';
import { leerParametrosDeCarga } from '@/server/parametros';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Carga masiva de unidades' };

/** Columnas del archivo de carga, en el orden en que se recomienda escribirlas. */
const COLUMNAS = [
  {
    nombre: 'Código',
    contenido:
      'Código único de la unidad: hasta 20 letras, números o guiones. Por ejemplo, RF-041.',
  },
  { nombre: 'Nombre', contenido: 'Nombre de la unidad, de 3 a 150 caracteres.' },
  {
    nombre: 'Tipo',
    contenido:
      'Dirección Regional, Residencia Familiar, Programa de Familias de Acogida (o Programa FAE) u Otra unidad.',
  },
  {
    nombre: 'Código superior',
    contenido:
      'Código de la unidad de la que depende. Puede ser una unidad ya registrada o una que venga en el mismo archivo, en cualquier fila.',
  },
  {
    nombre: 'Región',
    contenido:
      'Solo para las direcciones regionales: número (por ejemplo, 08) o nombre de la región. Las demás unidades toman la región de su unidad superior.',
  },
] as const;

/**
 * Carga masiva de unidades (J.9, L.5): se revisa el archivo, se muestra cada fila con sus errores y
 * se guardan todas las unidades o ninguna.
 */
export default async function CargaMasivaDeUnidades() {
  await exigirPermisoEnPagina('admin.unidades');
  const { maxFilas } = await leerParametrosDeCarga();

  return (
    <div className="space-y-8">
      <EnlaceDeRegreso href="/administracion/unidades">Unidades organizacionales</EnlaceDeRegreso>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Carga masiva de unidades</h1>
        <p className="text-muted-foreground">
          Revise el archivo antes de cargarlo. Si una fila tiene errores, no se carga ninguna.
        </p>
      </div>

      <section aria-labelledby="formato-del-archivo" className="space-y-3">
        <h2 id="formato-del-archivo" className="text-lg font-semibold">
          Formato del archivo
        </h2>
        <p className="text-sm text-muted-foreground">
          Una unidad por fila, hasta {formatearEntero(maxFilas)} filas. La primera fila lleva los
          nombres de las columnas, con o sin tildes y en cualquier orden.
        </p>
        <div className="overflow-x-auto rounded-md border">
          <Table aria-label="Columnas del archivo">
            <TableHeader>
              <TableRow>
                <TableHead>Columna</TableHead>
                <TableHead>Contenido</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {COLUMNAS.map((columna) => (
                <TableRow key={columna.nombre}>
                  <TableCell className="font-medium">{columna.nombre}</TableCell>
                  <TableCell className="whitespace-normal">{columna.contenido}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <section aria-labelledby="cargar-archivo" className="space-y-3">
        <h2 id="cargar-archivo" className="text-lg font-semibold">
          Cargar archivo
        </h2>
        <CargaDeUnidades />
      </section>
    </div>
  );
}

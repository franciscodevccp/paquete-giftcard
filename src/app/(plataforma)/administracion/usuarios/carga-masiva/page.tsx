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
import { CargaDeUsuarios } from '@/components/usuarios/carga-de-usuarios';
import { formatearEntero } from '@/lib/formato';
import { LARGO_MAXIMO_DE_CARGO, LARGO_MAXIMO_DE_NOMBRE_DE_USUARIO } from '@/lib/usuarios';
import { leerParametrosDeCarga } from '@/server/parametros';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Carga masiva de usuarios' };

/** Columnas del archivo de carga, en el orden en que se recomienda escribirlas. */
const COLUMNAS = [
  {
    nombre: 'Nombre',
    contenido: `Nombre completo, de 3 a ${LARGO_MAXIMO_DE_NOMBRE_DE_USUARIO} caracteres.`,
  },
  {
    nombre: 'Correo',
    contenido: 'Correo institucional, distinto para cada usuario. Con él ingresa a la plataforma.',
  },
  {
    nombre: 'Cargo',
    contenido: `Opcional, hasta ${LARGO_MAXIMO_DE_CARGO} caracteres.`,
  },
  {
    nombre: 'Código de unidad',
    contenido: 'Código de su unidad principal, activa y a su alcance. Por ejemplo, RF-041.',
  },
  {
    nombre: 'Rol',
    contenido:
      'Opcional: nombre de un rol activo, como «Responsable de rendición». Se asigna con alcance en la unidad del usuario.',
  },
] as const;

/**
 * Carga masiva de usuarios (J.9, L.5): se revisa el archivo, se muestra cada fila con sus errores y
 * se guardan todos los usuarios o ninguno.
 */
export default async function CargaMasivaDeUsuarios() {
  await exigirPermisoEnPagina('admin.usuarios');
  const { maxFilas } = await leerParametrosDeCarga();

  return (
    <div className="space-y-8">
      <EnlaceDeRegreso href="/administracion/usuarios">Usuarios</EnlaceDeRegreso>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Carga masiva de usuarios</h1>
        <p className="max-w-2xl text-muted-foreground">
          Revise el archivo antes de cargarlo. Si una fila tiene errores, no se carga ninguna. Los
          usuarios quedan activos y sin contraseña: cada uno define la suya con «¿Olvidó su
          contraseña?» en la pantalla de ingreso, o usted le envía el enlace desde su ficha.
        </p>
      </div>

      <section aria-labelledby="formato-del-archivo" className="space-y-3">
        <h2 id="formato-del-archivo" className="text-lg font-semibold">
          Formato del archivo
        </h2>
        <p className="text-sm text-muted-foreground">
          Un usuario por fila, hasta {formatearEntero(maxFilas)} filas. La primera fila lleva los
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
        <CargaDeUsuarios />
      </section>
    </div>
  );
}

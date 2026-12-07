import type { Metadata } from 'next';
import Link from 'next/link';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EstadoVacio } from '@/components/comunes/estado-vacio';
import { TablaCompleta, type ColumnaDeTablaCompleta } from '@/components/comunes/tabla-completa';
import { formatearEntero } from '@/lib/formato';
import { listarCatalogos, type FilaDeCatalogo } from '@/server/consultas/catalogos';
import {
  listarCatalogosDeAdquisicion,
  type FilaDeCatalogoDeAdquisicion,
} from '@/server/consultas/catalogos-de-adquisicion';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Catálogos' };

const RUTA = '/administracion/catalogos';

/**
 * Catálogos (L.4; docs/04-modelo-de-datos.md, sección 10): las listas de valores que se ofrecen al
 * llenar los registros, con su descripción y cuántos valores activos tiene cada una. Es una lista
 * cerrada que define el código: se muestra completa. Aparte, los catálogos de adquisición de las
 * tarjetas, que tienen sus propios datos (C.3, C.4, C.6).
 */
export default async function Catalogos() {
  const usuario = await exigirPermisoNacionalEnPagina('admin.catalogos');
  const [catalogos, deAdquisicion] = await Promise.all([
    listarCatalogos(usuario),
    listarCatalogosDeAdquisicion(usuario),
  ]);

  const columnas: ColumnaDeTablaCompleta<FilaDeCatalogo>[] = [
    {
      clave: 'nombre',
      titulo: 'Catálogo',
      ancho: 'md:w-72',
      celda: (fila) => (
        <Link href={`${RUTA}/${fila.id}`} className="hover:underline">
          {fila.nombre}
        </Link>
      ),
    },
    {
      clave: 'descripcion',
      titulo: 'Descripción',
      celda: (fila) => (
        <span className="block min-w-56 whitespace-normal text-muted-foreground">
          {fila.descripcion}
        </span>
      ),
    },
    {
      clave: 'valores',
      titulo: 'Valores activos',
      alineacion: 'derecha',
      celda: (fila) => `${formatearEntero(fila.activos)} de ${formatearEntero(fila.total)}`,
    },
  ];

  const columnasDeAdquisicion: ColumnaDeTablaCompleta<FilaDeCatalogoDeAdquisicion>[] = [
    {
      clave: 'nombre',
      titulo: 'Catálogo',
      ancho: 'md:w-72',
      celda: (fila) => (
        <Link href={fila.ruta} className="hover:underline">
          {fila.nombre}
        </Link>
      ),
    },
    {
      clave: 'descripcion',
      titulo: 'Descripción',
      celda: (fila) => (
        <span className="block min-w-56 whitespace-normal text-muted-foreground">
          {fila.descripcion}
        </span>
      ),
    },
    {
      clave: 'valores',
      titulo: 'Valores activos',
      alineacion: 'derecha',
      celda: (fila) => `${formatearEntero(fila.activos)} de ${formatearEntero(fila.total)}`,
    },
  ];

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/administracion">Administración</EnlaceDeRegreso>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Catálogos</h1>
        <p className="max-w-3xl text-muted-foreground">
          Listas de valores que se ofrecen al llenar los registros. Un valor desactivado deja de
          ofrecerse, y los registros que ya lo usan lo conservan.
        </p>
      </div>

      {catalogos.length === 0 ? (
        <EstadoVacio
          titulo="No hay catálogos"
          descripcion="Los catálogos se cargan al iniciar la plataforma. Si no aparecen, avise al equipo de soporte."
        />
      ) : (
        <TablaCompleta
          titulo="Catálogos"
          columnas={columnas}
          filas={catalogos}
          claveDeFila={(fila) => fila.id}
        />
      )}

      <section aria-labelledby="catalogos-de-adquisicion" className="space-y-3">
        <div className="space-y-1">
          <h2 id="catalogos-de-adquisicion" className="text-lg font-semibold">
            Catálogos de adquisición
          </h2>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Proveedores, orígenes de adquisición, imputaciones presupuestarias y cuentas contables
            que se eligen al registrar una tarjeta.
          </p>
        </div>
        <TablaCompleta
          titulo="Catálogos de adquisición"
          columnas={columnasDeAdquisicion}
          filas={deAdquisicion}
          claveDeFila={(fila) => fila.clave}
        />
      </section>
    </div>
  );
}

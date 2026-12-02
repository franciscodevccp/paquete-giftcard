import type { Metadata } from 'next';
import Link from 'next/link';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { Button } from '@/components/ui/button';
import { formatearEntero } from '@/lib/formato';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  LISTADO_DE_ROLES,
  listarRoles,
  type FilaDeRol,
  type OrdenDeRoles,
} from '@/server/consultas/roles';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Perfiles y roles' };

const RUTA = '/administracion/roles';

/**
 * Perfiles y roles (B.1, B.2, L.2): los roles de la plataforma, con cuántos permisos da cada uno y
 * cuántos usuarios lo tienen vigente. Desde aquí se crean roles nuevos.
 */
export default async function Roles({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoNacionalEnPagina('admin.roles');
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_ROLES);
  const { filas, total } = await listarRoles(usuario, parametros);

  const columnas: ColumnaDeTabla<FilaDeRol, OrdenDeRoles>[] = [
    {
      clave: 'nombre',
      titulo: 'Rol',
      orden: 'nombre',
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
        <span className="block max-w-md text-muted-foreground">{fila.descripcion || '—'}</span>
      ),
    },
    {
      clave: 'tipo',
      titulo: 'Tipo',
      celda: (fila) => (fila.esSistema ? 'De sistema' : 'Creado en la plataforma'),
    },
    {
      clave: 'permisos',
      titulo: 'Permisos',
      alineacion: 'derecha',
      celda: (fila) => formatearEntero(fila.permisos),
    },
    {
      clave: 'usuarios',
      titulo: 'Usuarios con el rol',
      alineacion: 'derecha',
      celda: (fila) => formatearEntero(fila.usuarios),
    },
    {
      clave: 'estado',
      titulo: 'Estado',
      celda: (fila) =>
        fila.activo ? (
          <EtiquetaEstado etiqueta="Activo" tono="exito" />
        ) : (
          <EtiquetaEstado etiqueta="Desactivado" tono="neutro" />
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/administracion">Administración</EnlaceDeRegreso>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Perfiles y roles</h1>
          <p className="text-muted-foreground">
            Cada rol reúne permisos. El alcance se fija al asignarlo a cada usuario.
          </p>
        </div>
        <Button asChild>
          <Link href={`${RUTA}/nuevo`}>Nuevo rol</Link>
        </Button>
      </div>

      <FiltrosDeListado
        etiquetaDeBusqueda="Buscar por nombre"
        filtros={[
          {
            clave: 'tipo',
            etiqueta: 'Tipo',
            opciones: [
              { valor: 'sistema', etiqueta: 'De sistema' },
              { valor: 'propios', etiqueta: 'Creados en la plataforma' },
            ],
          },
          {
            clave: 'estado',
            etiqueta: 'Estado',
            opciones: [
              { valor: 'activos', etiqueta: 'Activos' },
              { valor: 'desactivados', etiqueta: 'Desactivados' },
            ],
          },
        ]}
      />

      <TablaPaginada
        titulo="Perfiles y roles"
        ruta={RUTA}
        columnas={columnas}
        filas={filas}
        claveDeFila={(fila) => fila.id}
        total={total}
        parametros={parametros}
        busqueda={busqueda}
        vacio={{
          titulo: 'No hay roles',
          descripcion: 'No hay roles que coincidan con la búsqueda o los filtros.',
        }}
      />
    </div>
  );
}

import type { Metadata } from 'next';
import Link from 'next/link';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { Button } from '@/components/ui/button';
import { EstadoDeUsuarioEtiqueta } from '@/components/usuarios/estado-de-usuario';
import { formatearFechaHora } from '@/lib/formato';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  LISTADO_DE_USUARIOS,
  listarUsuarios,
  type FilaDeUsuario,
  type OrdenDeUsuarios,
} from '@/server/consultas/usuarios';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Usuarios' };

const RUTA = '/administracion/usuarios';

/**
 * Usuarios (B.1, B.8, J.9): los usuarios cuya unidad principal está dentro del alcance, con su
 * estado, sus roles y su último acceso. Desde aquí se crean usuarios, de a uno o con carga masiva.
 */
export default async function Usuarios({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('admin.usuarios');
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_USUARIOS);
  const { filas, total } = await listarUsuarios(usuario, parametros);

  const columnas: ColumnaDeTabla<FilaDeUsuario, OrdenDeUsuarios>[] = [
    {
      clave: 'nombre',
      titulo: 'Nombre',
      orden: 'nombre',
      celda: (fila) => (
        <span className="block">
          <Link href={`${RUTA}/${fila.id}`} className="hover:underline">
            {fila.nombre}
          </Link>
          {fila.cargo && <span className="block text-xs text-muted-foreground">{fila.cargo}</span>}
        </span>
      ),
    },
    {
      clave: 'correo',
      titulo: 'Correo',
      orden: 'correo',
      celda: (fila) => <span className="break-all">{fila.correo}</span>,
    },
    {
      clave: 'unidad',
      titulo: 'Unidad principal',
      orden: 'unidad',
      celda: (fila) => fila.unidad.nombre,
    },
    {
      clave: 'roles',
      titulo: 'Roles',
      celda: (fila) => (fila.roles.length > 0 ? fila.roles.join(', ') : 'Sin roles'),
    },
    {
      clave: 'estado',
      titulo: 'Estado',
      celda: (fila) => <EstadoDeUsuarioEtiqueta estado={fila.estado} bloqueado={fila.bloqueado} />,
    },
    {
      clave: 'ultimoAcceso',
      titulo: 'Último acceso',
      orden: 'ultimoAcceso',
      celda: (fila) => (fila.ultimoAccesoEn ? formatearFechaHora(fila.ultimoAccesoEn) : 'Nunca'),
    },
  ];

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/administracion">Administración</EnlaceDeRegreso>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Usuarios</h1>
          <p className="text-muted-foreground">
            Usuarios de las unidades a su alcance, con su estado, sus roles y su último acceso.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href={`${RUTA}/nuevo`}>Nuevo usuario</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={`${RUTA}/carga-masiva`}>Carga masiva</Link>
          </Button>
        </div>
      </div>

      <FiltrosDeListado
        etiquetaDeBusqueda="Buscar por nombre, correo o cargo"
        filtros={[
          {
            clave: 'estado',
            etiqueta: 'Estado',
            opciones: [
              { valor: 'activos', etiqueta: 'Activos' },
              { valor: 'bloqueados', etiqueta: 'Bloqueados' },
              { valor: 'desactivados', etiqueta: 'Desactivados' },
            ],
          },
        ]}
      />

      <TablaPaginada
        titulo="Usuarios"
        ruta={RUTA}
        columnas={columnas}
        filas={filas}
        claveDeFila={(fila) => fila.id}
        total={total}
        parametros={parametros}
        busqueda={busqueda}
        vacio={{
          titulo: 'No hay usuarios',
          descripcion:
            'No hay usuarios que coincidan con la búsqueda o los filtros, o ninguno pertenece a una unidad de su alcance.',
        }}
      />
    </div>
  );
}

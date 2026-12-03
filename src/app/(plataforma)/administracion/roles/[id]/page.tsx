import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import {
  NavegacionDeSecciones,
  seccionesDeFicha,
} from '@/components/comunes/navegacion-de-secciones';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { BotonDeEstadoDeRol } from '@/components/roles/boton-de-estado-de-rol';
import { BotonQuitarRol } from '@/components/roles/boton-quitar-rol';
import { FormularioDeAsignacion } from '@/components/roles/formulario-de-asignacion';
import { FormularioDeRol } from '@/components/roles/formulario-de-rol';
import { formatearFecha } from '@/lib/formato';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  LISTADO_DE_ASIGNACIONES,
  listarAsignacionesDeRol,
  obtenerRol,
  type DetalleDeRol,
  type FilaDeAsignacion,
  type OrdenDeAsignaciones,
} from '@/server/consultas/roles';
import { unidadesAsignables } from '@/server/consultas/unidades';
import { permisosPorModulo } from '@/server/permisos/catalogo';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Rol' };

/**
 * Ficha de un rol (B.1, B.2, L.2): su matriz de permisos, la desactivación de un rol creado en la
 * plataforma y los usuarios que lo tienen vigente, con «Asignar rol» y «Quitar rol». Quien tiene el
 * rol no puede cambiarlo (segregación de funciones): ve la matriz sin poder editarla.
 */
export default async function FichaDeRol({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoNacionalEnPagina('admin.roles');
  const { id } = await params;
  const rol = await obtenerRol(usuario, id);
  if (!rol) notFound();

  const ruta = `/administracion/roles/${rol.id}`;
  const puedeAsignar = tienePermiso(usuario, 'admin.usuarios');
  const puedeCambiarEstado = !rol.esSistema && !rol.loTieneUsted;

  return (
    <div className="space-y-8">
      <EnlaceDeRegreso href="/administracion/roles">Perfiles y roles</EnlaceDeRegreso>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold">{rol.nombre}</h1>
          <div className="flex flex-wrap items-center gap-2">
            {rol.activo ? (
              <EtiquetaEstado etiqueta="Activo" tono="exito" />
            ) : (
              <EtiquetaEstado etiqueta="Desactivado" tono="neutro" />
            )}
            <span className="text-sm text-muted-foreground">
              {rol.esSistema ? 'Rol de sistema' : 'Creado en la plataforma'}
            </span>
          </div>
          {rol.descripcion && <p className="max-w-2xl text-muted-foreground">{rol.descripcion}</p>}
        </div>
        {puedeCambiarEstado && (
          <BotonDeEstadoDeRol
            id={rol.id}
            version={rol.version}
            activo={rol.activo}
            nombre={rol.nombre}
          />
        )}
      </div>

      <NavegacionDeSecciones
        etiqueta="Secciones de la ficha"
        secciones={seccionesDeFicha(ruta)}
        actual={ruta}
      />

      <section aria-labelledby="editar-rol" className="space-y-3">
        <h2 id="editar-rol" className="text-lg font-semibold">
          {rol.loTieneUsted ? 'Permisos del rol' : 'Editar'}
        </h2>
        {rol.loTieneUsted && (
          <p className="max-w-2xl text-sm text-muted-foreground">
            Usted tiene este rol, así que no puede cambiarlo: otra persona que administre la
            plataforma debe hacerlo.
          </p>
        )}
        {/* La versión en la clave rehace el formulario después de guardar, con la versión nueva. */}
        <FormularioDeRol
          key={rol.version}
          grupos={permisosPorModulo()}
          soloLectura={rol.loTieneUsted}
          rol={{
            id: rol.id,
            version: rol.version,
            nombre: rol.nombre,
            descripcion: rol.descripcion,
            esSistema: rol.esSistema,
            permisos: rol.permisos,
          }}
        />
      </section>

      {puedeAsignar && (
        <UsuariosConElRol rol={rol} ruta={ruta} busqueda={await searchParams} usuario={usuario} />
      )}
    </div>
  );
}

/** Usuarios con el rol vigente, dentro del alcance de `admin.usuarios`, con asignar y quitar. */
async function UsuariosConElRol({
  rol,
  ruta,
  busqueda,
  usuario,
}: {
  rol: DetalleDeRol;
  ruta: string;
  busqueda: ParametrosDeBusqueda;
  usuario: ContextoDeUsuario;
}) {
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_ASIGNACIONES);
  const [{ filas, total }, unidades] = await Promise.all([
    listarAsignacionesDeRol(usuario, rol.id, parametros),
    unidadesAsignables(usuario, 'admin.usuarios'),
  ]);

  const columnas: ColumnaDeTabla<FilaDeAsignacion, OrdenDeAsignaciones>[] = [
    { clave: 'usuario', titulo: 'Usuario', orden: 'usuario', celda: (fila) => fila.usuario.nombre },
    { clave: 'correo', titulo: 'Correo', celda: (fila) => fila.usuario.correo },
    {
      clave: 'unidad',
      titulo: 'Unidad de alcance',
      orden: 'unidad',
      celda: (fila) => `${fila.unidad.codigo} · ${fila.unidad.nombre}`,
    },
    {
      clave: 'desde',
      titulo: 'Desde',
      orden: 'desde',
      celda: (fila) => formatearFecha(fila.vigenteDesde),
    },
    {
      clave: 'acciones',
      titulo: 'Acciones',
      // Nadie se quita sus propios roles: el botón no se muestra en su fila.
      celda: (fila) =>
        fila.usuario.id === usuario.id ? (
          <span className="text-sm text-muted-foreground">Es usted</span>
        ) : (
          <BotonQuitarRol
            id={fila.id}
            usuario={fila.usuario.nombre}
            rol={rol.nombre}
            unidad={fila.unidad.nombre}
          />
        ),
    },
  ];

  return (
    <section aria-labelledby="usuarios-con-el-rol" className="space-y-4">
      <div className="space-y-1">
        <h2 id="usuarios-con-el-rol" className="text-lg font-semibold">
          Usuarios con este rol
        </h2>
        <p className="text-sm text-muted-foreground">
          Cada asignación rige en su unidad de alcance y en las unidades que dependen de ella.
        </p>
      </div>

      {rol.activo ? (
        <FormularioDeAsignacion rolId={rol.id} unidades={unidades} />
      ) : (
        <p className="text-sm text-muted-foreground">
          El rol está desactivado: reactívelo para asignarlo.
        </p>
      )}

      <TablaPaginada
        titulo="Usuarios con este rol"
        ruta={ruta}
        columnas={columnas}
        filas={filas}
        claveDeFila={(fila) => fila.id}
        total={total}
        parametros={parametros}
        busqueda={busqueda}
        vacio={{
          titulo: 'Nadie tiene este rol',
          descripcion:
            'Ningún usuario tiene este rol vigente en las unidades de su alcance. Asígnelo con el formulario de arriba.',
        }}
      />
    </section>
  );
}

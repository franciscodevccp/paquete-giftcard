import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import {
  NavegacionDeSecciones,
  seccionesDeFicha,
} from '@/components/comunes/navegacion-de-secciones';
import { BotonQuitarRol } from '@/components/roles/boton-quitar-rol';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { AccionesDeUsuario, type AccionDeUsuario } from '@/components/usuarios/acciones-de-usuario';
import { EstadoDeUsuarioEtiqueta } from '@/components/usuarios/estado-de-usuario';
import { FormularioDeRolDelUsuario } from '@/components/usuarios/formulario-de-rol-del-usuario';
import { FormularioDeEdicionDeUsuario } from '@/components/usuarios/formulario-de-usuario';
import { formatearFecha, formatearFechaHora } from '@/lib/formato';
import { unidadesAsignables } from '@/server/consultas/unidades';
import { obtenerUsuario, rolesAsignables, type FichaDeUsuario } from '@/server/consultas/usuarios';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Usuario' };

// En pantallas angostas, la tabla se desplaza de lado con la primera columna fija.
const PRIMERA_COLUMNA_TITULO = 'sticky left-0 z-10 bg-background';
const PRIMERA_COLUMNA = 'sticky left-0 bg-background font-medium';

/**
 * Acciones que se muestran según el estado del usuario. El servidor las vuelve a comprobar todas.
 * Nadie se bloquea, se desbloquea ni se desactiva a sí mismo, y una cuenta de demostración solo se
 * desbloquea cuando la bloquearon los intentos fallidos.
 */
function accionesPosibles(usuario: FichaDeUsuario): AccionDeUsuario[] {
  if (usuario.esQuienMira) return [];
  if (usuario.esCuentaDemo) return usuario.bloqueado ? ['desbloquear'] : [];
  if (usuario.estado === 'INACTIVO') return ['reactivar'];

  const acciones: AccionDeUsuario[] = [];
  if (usuario.bloqueado) acciones.push('desbloquear');
  if (usuario.estado === 'ACTIVO') acciones.push('bloquear');
  acciones.push('desactivar');
  if (!usuario.debeCambiarClave) acciones.push('forzarCambioDeClave');
  if (usuario.estado === 'ACTIVO') acciones.push('enviarEnlace');
  return acciones;
}

/**
 * Ficha de un usuario (B.1, B.3, B.7, B.8): sus datos y su estado, la edición, los cambios de
 * estado, sus roles vigentes con «Asignar rol» y «Quitar rol», y sus sesiones abiertas con «Cerrar
 * sesiones». Un usuario fuera del alcance responde «No encontramos lo que busca».
 */
export default async function FichaDeUsuarioPagina({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const visor = await exigirPermisoEnPagina('admin.usuarios');
  const { id } = await params;
  const usuario = await obtenerUsuario(visor, id);
  if (!usuario) notFound();
  const ruta = `/administracion/usuarios/${usuario.id}`;

  const [unidades, roles] = await Promise.all([
    unidadesAsignables(visor, 'admin.usuarios'),
    rolesAsignables(visor),
  ]);
  // La unidad actual se ofrece aunque esté desactivada: mantenerla no la cambia.
  const unidadesParaEditar = unidades.some((unidad) => unidad.id === usuario.unidad.id)
    ? unidades
    : [
        {
          id: usuario.unidad.id,
          codigo: usuario.unidad.codigo,
          nombre: `${usuario.unidad.nombre} (desactivada)`,
        },
        ...unidades,
      ];
  const acciones = accionesPosibles(usuario);
  const sePuedeModificar = !usuario.esCuentaDemo;
  const puedeAsignarRoles =
    sePuedeModificar && !usuario.esQuienMira && usuario.estado !== 'INACTIVO';

  return (
    <div className="space-y-8">
      <EnlaceDeRegreso href="/administracion/usuarios">Usuarios</EnlaceDeRegreso>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold break-words">{usuario.nombre}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <EstadoDeUsuarioEtiqueta estado={usuario.estado} bloqueado={usuario.bloqueado} />
            {usuario.esCuentaDemo && (
              <EtiquetaEstado etiqueta="Cuenta de demostración" tono="informacion" />
            )}
            {usuario.debeCambiarClave && (
              <EtiquetaEstado etiqueta="Debe cambiar su contraseña" tono="advertencia" />
            )}
          </div>
        </div>
        {acciones.length > 0 && (
          <AccionesDeUsuario
            usuario={{
              id: usuario.id,
              version: usuario.version,
              nombre: usuario.nombre,
              correo: usuario.correo,
            }}
            acciones={acciones}
            sesionesAbiertas={usuario.sesiones.length}
          />
        )}
      </div>

      <NavegacionDeSecciones
        etiqueta="Secciones de la ficha"
        secciones={seccionesDeFicha(ruta)}
        actual={ruta}
      />

      {usuario.esCuentaDemo && (
        <p className="max-w-2xl text-sm text-muted-foreground">
          Es una cuenta de demostración: no se edita, no se bloquea ni se desactiva, y sus roles, su
          contraseña y sus sesiones no se cambian. Así la DEMO sigue disponible para todos.
        </p>
      )}
      {usuario.esQuienMira && (
        <p className="max-w-2xl text-sm text-muted-foreground">
          Es su propia cuenta: no puede bloquearla, desactivarla ni cambiar sus roles. Su contraseña
          y sus sesiones se administran en Mi cuenta.
        </p>
      )}

      <section aria-labelledby="datos-del-usuario" className="space-y-3">
        <h2 id="datos-del-usuario" className="text-lg font-semibold">
          Datos del usuario
        </h2>
        <dl className="grid max-w-xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Correo</dt>
          <dd className="break-all">{usuario.correo}</dd>
          <dt className="text-muted-foreground">Cargo</dt>
          <dd>{usuario.cargo ?? '—'}</dd>
          <dt className="text-muted-foreground">Unidad principal</dt>
          <dd>
            {usuario.unidad.codigo} · {usuario.unidad.nombre}
          </dd>
          <dt className="text-muted-foreground">Último acceso</dt>
          <dd>{usuario.ultimoAccesoEn ? formatearFechaHora(usuario.ultimoAccesoEn) : 'Nunca'}</dd>
          {usuario.estado === 'ACTIVO' && usuario.bloqueado && usuario.bloqueadoHasta && (
            <>
              <dt className="text-muted-foreground">Bloqueo por intentos fallidos</dt>
              <dd>Hasta {formatearFechaHora(usuario.bloqueadoHasta)}</dd>
            </>
          )}
          <dt className="text-muted-foreground">Creado</dt>
          <dd>{formatearFecha(usuario.creadoEn)}</dd>
        </dl>
      </section>

      {sePuedeModificar && (
        <section aria-labelledby="editar-usuario" className="space-y-3">
          <h2 id="editar-usuario" className="text-lg font-semibold">
            Editar
          </h2>
          {/* La versión en la clave rehace el formulario después de guardar, con la versión nueva. */}
          <FormularioDeEdicionDeUsuario
            key={usuario.version}
            unidades={unidadesParaEditar}
            usuario={{
              id: usuario.id,
              version: usuario.version,
              nombre: usuario.nombre,
              correo: usuario.correo,
              cargo: usuario.cargo ?? '',
              unidadPrincipalId: usuario.unidad.id,
            }}
          />
        </section>
      )}

      <section aria-labelledby="roles-del-usuario" className="space-y-4">
        <div className="space-y-1">
          <h2 id="roles-del-usuario" className="text-lg font-semibold">
            Roles vigentes
          </h2>
          <p className="text-sm text-muted-foreground">
            Cada rol rige en su unidad de alcance y en las unidades que dependen de ella.
          </p>
        </div>
        {usuario.roles.length === 0 ? (
          <p className="text-sm">No tiene roles vigentes: solo puede entrar a Inicio y Ayuda.</p>
        ) : (
          <div className="rounded-lg border">
            <Table aria-label="Roles vigentes">
              <TableHeader>
                <TableRow>
                  <TableHead className={PRIMERA_COLUMNA_TITULO}>Rol</TableHead>
                  <TableHead>Unidad de alcance</TableHead>
                  <TableHead>Desde</TableHead>
                  <TableHead>Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {usuario.roles.map((asignacion) => (
                  <TableRow key={asignacion.id}>
                    <TableCell className={PRIMERA_COLUMNA}>{asignacion.rol}</TableCell>
                    <TableCell>
                      {asignacion.unidad.codigo} · {asignacion.unidad.nombre}
                    </TableCell>
                    <TableCell>{formatearFecha(asignacion.vigenteDesde)}</TableCell>
                    <TableCell>
                      {asignacion.puedeQuitar ? (
                        <BotonQuitarRol
                          id={asignacion.id}
                          usuario={usuario.nombre}
                          rol={asignacion.rol}
                          unidad={asignacion.unidad.nombre}
                        />
                      ) : (
                        <span className="text-sm text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {puedeAsignarRoles && (
          <FormularioDeRolDelUsuario correo={usuario.correo} roles={roles} unidades={unidades} />
        )}
      </section>

      <section aria-labelledby="sesiones-del-usuario" className="space-y-4">
        <div className="space-y-1">
          <h2 id="sesiones-del-usuario" className="text-lg font-semibold">
            Sesiones abiertas
          </h2>
          <p className="text-sm text-muted-foreground">
            Una sesión se cierra sola tras su tiempo de inactividad o a las 12 horas de iniciada.
          </p>
        </div>
        {usuario.sesiones.length === 0 ? (
          <p className="text-sm">No tiene sesiones abiertas.</p>
        ) : (
          <>
            <div className="rounded-lg border">
              <Table aria-label="Sesiones abiertas">
                <TableHeader>
                  <TableRow>
                    <TableHead className={PRIMERA_COLUMNA_TITULO}>Inicio</TableHead>
                    <TableHead>Última actividad</TableHead>
                    <TableHead>Navegador</TableHead>
                    {/* La cuenta de demostración la usan varias personas: sus IP no se muestran. */}
                    {!usuario.esCuentaDemo && <TableHead>IP</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {usuario.sesiones.map((sesion) => (
                    <TableRow key={sesion.id}>
                      <TableCell className={PRIMERA_COLUMNA}>
                        {formatearFechaHora(sesion.inicio)}
                      </TableCell>
                      <TableCell>{formatearFechaHora(sesion.ultimaActividad)}</TableCell>
                      <TableCell>{sesion.navegador}</TableCell>
                      {!usuario.esCuentaDemo && <TableCell>{sesion.ip ?? '—'}</TableCell>}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {sePuedeModificar && !usuario.esQuienMira && (
              <AccionesDeUsuario
                usuario={{
                  id: usuario.id,
                  version: usuario.version,
                  nombre: usuario.nombre,
                  correo: usuario.correo,
                }}
                acciones={['cerrarSesiones']}
                sesionesAbiertas={usuario.sesiones.length}
              />
            )}
          </>
        )}
      </section>
    </div>
  );
}

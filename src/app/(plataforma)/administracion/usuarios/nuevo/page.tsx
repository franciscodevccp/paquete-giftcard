import type { Metadata } from 'next';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { FormularioDeUsuarioNuevo } from '@/components/usuarios/formulario-de-usuario';
import { unidadesAsignables } from '@/server/consultas/unidades';
import { leerParametrosDeSeguridad } from '@/server/parametros';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Nuevo usuario' };

/**
 * Nuevo usuario (B.1, J.9). La unidad principal se elige entre las activas del alcance. Los roles se
 * asignan después, en la ficha del usuario.
 */
export default async function NuevoUsuario() {
  const usuario = await exigirPermisoEnPagina('admin.usuarios');
  const [unidades, { claveLargoMinimo }] = await Promise.all([
    unidadesAsignables(usuario, 'admin.usuarios'),
    leerParametrosDeSeguridad(),
  ]);

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/administracion/usuarios">Usuarios</EnlaceDeRegreso>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Nuevo usuario</h1>
        <p className="max-w-2xl text-muted-foreground">
          El usuario ingresa con la contraseña temporal y debe cambiarla en su primer ingreso. Sus
          roles se asignan después, en su ficha.
        </p>
      </div>
      <FormularioDeUsuarioNuevo unidades={unidades} largoMinimoDeClave={claveLargoMinimo} />
    </div>
  );
}

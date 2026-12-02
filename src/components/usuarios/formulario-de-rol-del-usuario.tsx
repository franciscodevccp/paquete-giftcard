'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { BotonEnviar, CampoSeleccion } from '@/components/comunes/formulario';
import { esquemaDeAsignacionDeRol } from '@/lib/roles';
import { asignarRol } from '@/server/acciones/roles';

type Datos = z.input<typeof esquemaDeAsignacionDeRol>;

type Opcion = { id: string; codigo?: string; nombre: string };

/**
 * «Asignar rol» desde la ficha del usuario (B.1): el rol y la unidad de alcance. Usa la misma acción
 * que la ficha del rol, con el correo del usuario.
 */
export function FormularioDeRolDelUsuario({
  correo,
  roles,
  unidades,
}: {
  correo: string;
  roles: readonly Opcion[];
  unidades: readonly Opcion[];
}) {
  const router = useRouter();
  const formulario = useForm<Datos, unknown, z.output<typeof esquemaDeAsignacionDeRol>>({
    resolver: zodResolver(esquemaDeAsignacionDeRol),
    defaultValues: { rolId: '', correo, unidadId: '' },
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await asignarRol(datos);
    if (resultado.ok) {
      toast.success('Se asignó el rol.');
      formulario.reset({ rolId: '', correo, unidadId: datos.unidadId });
      router.refresh();
      return;
    }
    aplicarErroresDeCampos(formulario, resultado.error, ['rolId', 'unidadId']);
  });

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="max-w-xl space-y-4">
      <CampoSeleccion
        control={formulario.control}
        nombre="rolId"
        etiqueta="Rol"
        opciones={roles.map((rol) => ({ valor: rol.id, etiqueta: rol.nombre }))}
      />
      <CampoSeleccion
        control={formulario.control}
        nombre="unidadId"
        etiqueta="Unidad de alcance"
        descripcion="El rol rige en esta unidad y en todas las que dependen de ella."
        opciones={unidades.map((unidad) => ({
          valor: unidad.id,
          etiqueta: unidad.codigo ? `${unidad.codigo} · ${unidad.nombre}` : unidad.nombre,
        }))}
      />
      <BotonEnviar enviando={formulario.formState.isSubmitting} textoEnviando="Asignando…">
        Asignar rol
      </BotonEnviar>
    </form>
  );
}

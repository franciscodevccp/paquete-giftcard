'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { BotonEnviar, CampoSeleccion, CampoTexto } from '@/components/comunes/formulario';
import { esquemaDeAsignacionDeRol } from '@/lib/roles';
import { asignarRol } from '@/server/acciones/roles';

type Datos = z.input<typeof esquemaDeAsignacionDeRol>;

type Unidad = { id: string; codigo: string; nombre: string };

/**
 * «Asignar rol» (B.1): el correo del usuario y la unidad de alcance. El rol rige desde ese momento
 * en la unidad elegida y en todas las que dependen de ella.
 */
export function FormularioDeAsignacion({
  rolId,
  unidades,
}: {
  rolId: string;
  unidades: readonly Unidad[];
}) {
  const router = useRouter();
  const formulario = useForm<Datos, unknown, z.output<typeof esquemaDeAsignacionDeRol>>({
    resolver: zodResolver(esquemaDeAsignacionDeRol),
    defaultValues: { rolId, correo: '', unidadId: '' },
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await asignarRol(datos);
    if (resultado.ok) {
      toast.success('Se asignó el rol.');
      formulario.reset({ rolId, correo: '', unidadId: datos.unidadId });
      router.refresh();
      return;
    }
    aplicarErroresDeCampos(formulario, resultado.error, ['correo', 'unidadId']);
  });

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="max-w-xl space-y-4">
      <CampoTexto
        control={formulario.control}
        nombre="correo"
        etiqueta="Correo del usuario"
        tipo="email"
        autoComplete="off"
      />
      <CampoSeleccion
        control={formulario.control}
        nombre="unidadId"
        etiqueta="Unidad de alcance"
        descripcion="El rol rige en esta unidad y en todas las que dependen de ella."
        opciones={unidades.map((unidad) => ({
          valor: unidad.id,
          etiqueta: `${unidad.codigo} · ${unidad.nombre}`,
        }))}
      />
      <BotonEnviar enviando={formulario.formState.isSubmitting} textoEnviando="Asignando…">
        Asignar rol
      </BotonEnviar>
    </form>
  );
}

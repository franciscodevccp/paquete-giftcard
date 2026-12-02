'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { BotonEnviar, CampoTexto } from '@/components/comunes/formulario';
import { esquemaDeEdicionDeCentro, esquemaDeEdicionDeUnidad } from '@/lib/unidades';
import {
  editarCentroDeResponsabilidad,
  editarUnidadOrganizacional,
} from '@/server/acciones/unidades';

type Datos = z.input<typeof esquemaDeEdicionDeUnidad>;

/**
 * Edición del código y el nombre de una unidad o de un centro de responsabilidad. Cambiar el código
 * de una unidad actualiza la ruta de las que dependen de ella.
 */
export function FormularioDeEdicion({
  registro,
  tipo,
}: {
  registro: Datos;
  tipo: 'unidad' | 'centro';
}) {
  const router = useRouter();
  const esquema = tipo === 'unidad' ? esquemaDeEdicionDeUnidad : esquemaDeEdicionDeCentro;
  const formulario = useForm<Datos, unknown, z.output<typeof esquema>>({
    resolver: zodResolver(esquema),
    defaultValues: registro,
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado =
      tipo === 'unidad'
        ? await editarUnidadOrganizacional(datos)
        : await editarCentroDeResponsabilidad(datos);
    if (resultado.ok) {
      toast.success('Se guardaron los cambios.');
      router.refresh();
      return;
    }
    aplicarErroresDeCampos(formulario, resultado.error, ['codigo', 'nombre']);
  });

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="max-w-xl space-y-4">
      <CampoTexto
        control={formulario.control}
        nombre="codigo"
        etiqueta="Código"
        descripcion="Hasta 20 letras, números o guiones."
      />
      <CampoTexto control={formulario.control} nombre="nombre" etiqueta="Nombre" />
      <BotonEnviar enviando={formulario.formState.isSubmitting}>Guardar cambios</BotonEnviar>
    </form>
  );
}

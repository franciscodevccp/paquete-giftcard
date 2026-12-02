'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { BotonEnviar, CampoSeleccion, CampoTexto } from '@/components/comunes/formulario';
import { esquemaDeCentroNuevo } from '@/lib/unidades';
import { crearCentroDeResponsabilidad } from '@/server/acciones/unidades';

type Datos = z.input<typeof esquemaDeCentroNuevo>;

/** Nuevo centro de responsabilidad (D.1), ligado a una unidad activa. */
export function FormularioDeCentro({
  unidades,
}: {
  unidades: readonly { id: string; codigo: string; nombre: string }[];
}) {
  const router = useRouter();
  const formulario = useForm<Datos, unknown, z.output<typeof esquemaDeCentroNuevo>>({
    resolver: zodResolver(esquemaDeCentroNuevo),
    defaultValues: { codigo: '', nombre: '', unidadId: '' },
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await crearCentroDeResponsabilidad(datos);
    if (resultado.ok) {
      toast.success('Se creó el centro de responsabilidad.');
      router.push('/administracion/centros-responsabilidad');
      return;
    }
    aplicarErroresDeCampos(formulario, resultado.error, ['codigo', 'nombre', 'unidadId']);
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
      <CampoSeleccion
        control={formulario.control}
        nombre="unidadId"
        etiqueta="Unidad"
        opciones={unidades.map((unidad) => ({
          valor: unidad.id,
          etiqueta: `${unidad.codigo} · ${unidad.nombre}`,
        }))}
      />
      <BotonEnviar enviando={formulario.formState.isSubmitting}>
        Crear centro de responsabilidad
      </BotonEnviar>
    </form>
  );
}

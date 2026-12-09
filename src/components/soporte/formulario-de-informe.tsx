'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { BotonEnviar, CampoTexto } from '@/components/comunes/formulario';
import { esquemaDeInforme, type EntradaDeInforme } from '@/lib/mantenciones';
import { generarInformeDeDisponibilidad } from '@/server/acciones/mantenciones';

/**
 * «Generar informe» (K.15): el informe de disponibilidad de un mes que ya terminó y no lo tiene.
 * La plataforma genera solo el del mes anterior el día 1; este sirve para un mes que quedó sin él.
 */
export function FormularioDeInforme() {
  const router = useRouter();
  const formulario = useForm<z.input<typeof esquemaDeInforme>, unknown, EntradaDeInforme>({
    resolver: zodResolver(esquemaDeInforme),
    defaultValues: { mes: '' },
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await generarInformeDeDisponibilidad(datos);
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, ['mes']);
      return;
    }
    toast.success('Se generó el informe de disponibilidad.');
    formulario.reset({ mes: '' });
    router.refresh();
  });

  return (
    <form
      onSubmit={(evento) => void enviar(evento)}
      noValidate
      className="flex max-w-xl flex-col gap-3 sm:flex-row sm:items-start"
    >
      <div className="sm:w-64">
        <CampoTexto
          control={formulario.control}
          nombre="mes"
          etiqueta="Mes"
          tipo="month"
          descripcion="Un mes que ya terminó, por ejemplo 2026-11."
        />
      </div>
      <div className="sm:pt-6">
        <BotonEnviar enviando={formulario.formState.isSubmitting} textoEnviando="Generando…">
          Generar informe
        </BotonEnviar>
      </div>
    </form>
  );
}

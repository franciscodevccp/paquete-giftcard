'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { BotonEnviar, CampoTexto } from '@/components/comunes/formulario';
import { esquemaDeImputacionNueva, type ImputacionNueva } from '@/lib/catalogos-de-adquisicion';
import {
  crearImputacionPresupuestaria,
  editarImputacionPresupuestaria,
} from '@/server/acciones/catalogos-de-adquisicion';

type Datos = z.input<typeof esquemaDeImputacionNueva>;

const CAMPOS = ['codigo', 'subtitulo', 'item', 'asignacion', 'denominacion'] as const;

type Registro = {
  id: string;
  version: number;
  codigo: string;
  subtitulo: string;
  item: string;
  asignacion: string;
  denominacion: string;
};

/**
 * Nueva imputación presupuestaria o edición de una (C.6): su código y su lugar en el clasificador
 * presupuestario (subtítulo, ítem y asignación).
 */
export function FormularioDeImputacion({ registro }: { registro?: Registro }) {
  const router = useRouter();
  const formulario = useForm<Datos, unknown, ImputacionNueva>({
    resolver: zodResolver(esquemaDeImputacionNueva),
    defaultValues: registro
      ? {
          codigo: registro.codigo,
          subtitulo: registro.subtitulo,
          item: registro.item,
          asignacion: registro.asignacion,
          denominacion: registro.denominacion,
        }
      : { codigo: '', subtitulo: '', item: '', asignacion: '', denominacion: '' },
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = registro
      ? await editarImputacionPresupuestaria({
          ...datos,
          id: registro.id,
          version: registro.version,
        })
      : await crearImputacionPresupuestaria(datos);
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, CAMPOS);
      return;
    }
    if (registro) {
      toast.success('Se guardaron los cambios.');
      router.refresh();
      return;
    }
    toast.success('Se creó la imputación presupuestaria.');
    router.push('/administracion/catalogos/imputaciones');
  });

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="max-w-xl space-y-4">
      <CampoTexto
        control={formulario.control}
        nombre="codigo"
        etiqueta="Código"
        descripcion="De 2 a 20 letras, números, puntos o guiones, por ejemplo 24.01.004."
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <CampoTexto
          control={formulario.control}
          nombre="subtitulo"
          etiqueta="Subtítulo"
          modoDeEntrada="numeric"
        />
        <CampoTexto
          control={formulario.control}
          nombre="item"
          etiqueta="Ítem"
          modoDeEntrada="numeric"
        />
        <CampoTexto
          control={formulario.control}
          nombre="asignacion"
          etiqueta="Asignación"
          modoDeEntrada="numeric"
        />
      </div>
      <CampoTexto control={formulario.control} nombre="denominacion" etiqueta="Denominación" />
      <BotonEnviar enviando={formulario.formState.isSubmitting}>
        {registro ? 'Guardar cambios' : 'Crear imputación presupuestaria'}
      </BotonEnviar>
    </form>
  );
}

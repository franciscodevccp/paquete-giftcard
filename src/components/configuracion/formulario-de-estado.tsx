'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import {
  BotonEnviar,
  CampoAreaDeTexto,
  CampoSeleccion,
  CampoTexto,
} from '@/components/comunes/formulario';
import { esquemaDeEdicionDeEstado } from '@/lib/configuracion';
import { NOMBRES_DE_TONO, TONOS_DE_ESTADO, type TonoDeEstado } from '@/lib/estados';
import { editarEstado } from '@/server/acciones/configuracion';

type Datos = z.input<typeof esquemaDeEdicionDeEstado>;

const COLORES = TONOS_DE_ESTADO.map((tono) => ({ valor: tono, etiqueta: NOMBRES_DE_TONO[tono] }));

/**
 * Etiqueta, color y descripción de un estado (L.4, C.8), con la etiqueta como se verá en toda la
 * plataforma. El código del estado y su significado no cambian.
 */
export function FormularioDeEstado({
  estado,
}: {
  estado: {
    id: string;
    version: number;
    etiqueta: string;
    tono: TonoDeEstado;
    descripcion: string;
  };
}) {
  const router = useRouter();
  const formulario = useForm<Datos, unknown, z.output<typeof esquemaDeEdicionDeEstado>>({
    resolver: zodResolver(esquemaDeEdicionDeEstado),
    defaultValues: {
      id: estado.id,
      version: estado.version,
      etiqueta: estado.etiqueta,
      color: estado.tono,
      descripcion: estado.descripcion,
    },
  });
  const [etiqueta, color] = useWatch({ control: formulario.control, name: ['etiqueta', 'color'] });

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await editarEstado(datos);
    if (resultado.ok) {
      toast.success('Se guardaron los cambios del estado.');
      router.refresh();
      return;
    }
    aplicarErroresDeCampos(formulario, resultado.error, ['etiqueta', 'color', 'descripcion']);
  });

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="max-w-xl space-y-4">
      <CampoTexto
        control={formulario.control}
        nombre="etiqueta"
        etiqueta="Etiqueta"
        descripcion="Cómo se muestra el estado en toda la plataforma. De 2 a 40 caracteres, sin repetirse en la misma entidad."
      />
      <CampoSeleccion
        control={formulario.control}
        nombre="color"
        etiqueta="Color"
        opciones={COLORES}
      />
      <div className="space-y-2">
        <p className="text-sm font-medium">Así se verá</p>
        <EtiquetaEstado etiqueta={etiqueta.trim() || estado.etiqueta} tono={color} />
      </div>
      <CampoAreaDeTexto
        control={formulario.control}
        nombre="descripcion"
        etiqueta="Descripción"
        descripcion="Qué significa este estado. Opcional, hasta 300 caracteres."
        largoMaximo={300}
      />
      <BotonEnviar enviando={formulario.formState.isSubmitting}>Guardar cambios</BotonEnviar>
    </form>
  );
}

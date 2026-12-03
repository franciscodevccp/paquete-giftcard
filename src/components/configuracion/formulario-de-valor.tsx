'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { BotonEnviar, CampoSeleccion, CampoTexto } from '@/components/comunes/formulario';
import { esquemaDeEdicionDeValor, esquemaDeValorNuevo } from '@/lib/configuracion';
import { crearValorDeCatalogo, editarValorDeCatalogo } from '@/server/acciones/configuracion';

const DESCRIPCION_DEL_NOMBRE = 'De 2 a 100 caracteres. No puede repetirse en el catálogo.';
const DESCRIPCION_DEL_ORDEN =
  'Posición en las listas que lo ofrecen, de 1 a 999: los números menores van primero.';

type DatosNuevos = z.input<typeof esquemaDeValorNuevo>;

/**
 * Nuevo valor de un catálogo (L.4, J.12). En los subestados pide además el estado de la tarjeta al
 * que pertenece. Al crearlo vuelve a los valores del catálogo.
 */
export function FormularioDeValorNuevo({
  catalogoId,
  ordenSugerido,
  estados,
}: {
  catalogoId: string;
  ordenSugerido: number;
  /** Solo en los subestados: los estados de la tarjeta, para elegir el suyo. */
  estados?: readonly { valor: string; etiqueta: string }[];
}) {
  const router = useRouter();
  const formulario = useForm<DatosNuevos, unknown, z.output<typeof esquemaDeValorNuevo>>({
    resolver: zodResolver(esquemaDeValorNuevo),
    defaultValues: {
      catalogoId,
      codigo: '',
      nombre: '',
      orden: String(ordenSugerido),
      ...(estados ? { estado: '' } : {}),
    },
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await crearValorDeCatalogo(datos);
    if (resultado.ok) {
      toast.success('Se agregó el valor al catálogo.');
      router.push(`/administracion/catalogos/${catalogoId}`);
      return;
    }
    aplicarErroresDeCampos(formulario, resultado.error, ['codigo', 'nombre', 'orden', 'estado']);
  });

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="max-w-xl space-y-4">
      <CampoTexto
        control={formulario.control}
        nombre="codigo"
        etiqueta="Código"
        descripcion="De 2 a 40 letras, números, guiones o guiones bajos. Se guarda en mayúsculas y no cambia después."
      />
      <CampoTexto
        control={formulario.control}
        nombre="nombre"
        etiqueta="Nombre"
        descripcion={DESCRIPCION_DEL_NOMBRE}
      />
      <CampoTexto
        control={formulario.control}
        nombre="orden"
        etiqueta="Orden"
        modoDeEntrada="numeric"
        descripcion={DESCRIPCION_DEL_ORDEN}
      />
      {estados && (
        <CampoSeleccion
          control={formulario.control}
          nombre="estado"
          etiqueta="Estado de la tarjeta"
          descripcion="El subestado detalla este estado. No cambia después."
          opciones={estados}
        />
      )}
      <BotonEnviar enviando={formulario.formState.isSubmitting}>Agregar valor</BotonEnviar>
    </form>
  );
}

type DatosDeEdicion = z.input<typeof esquemaDeEdicionDeValor>;

/** Edición del nombre y el orden de un valor de catálogo (L.4). El código no cambia. */
export function FormularioDeEdicionDeValor({
  valor,
}: {
  valor: { id: string; version: number; nombre: string; orden: number };
}) {
  const router = useRouter();
  const formulario = useForm<DatosDeEdicion, unknown, z.output<typeof esquemaDeEdicionDeValor>>({
    resolver: zodResolver(esquemaDeEdicionDeValor),
    defaultValues: {
      id: valor.id,
      version: valor.version,
      nombre: valor.nombre,
      orden: String(valor.orden),
    },
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await editarValorDeCatalogo(datos);
    if (resultado.ok) {
      toast.success('Se guardaron los cambios.');
      router.refresh();
      return;
    }
    aplicarErroresDeCampos(formulario, resultado.error, ['nombre', 'orden']);
  });

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="max-w-xl space-y-4">
      <CampoTexto
        control={formulario.control}
        nombre="nombre"
        etiqueta="Nombre"
        descripcion={DESCRIPCION_DEL_NOMBRE}
      />
      <CampoTexto
        control={formulario.control}
        nombre="orden"
        etiqueta="Orden"
        modoDeEntrada="numeric"
        descripcion={DESCRIPCION_DEL_ORDEN}
      />
      <BotonEnviar enviando={formulario.formState.isSubmitting}>Guardar cambios</BotonEnviar>
    </form>
  );
}

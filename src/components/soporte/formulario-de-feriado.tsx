'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { BotonEnviar, CampoTexto } from '@/components/comunes/formulario';
import {
  esquemaDeEdicionDeFeriado,
  esquemaDeFeriadoNuevo,
  LARGO_DEL_NOMBRE_DE_FERIADO,
  type EdicionDeFeriado,
  type FeriadoNuevo,
} from '@/lib/niveles-de-servicio';
import { agregarFeriado, editarFeriado } from '@/server/acciones/niveles-de-servicio';

const DESCRIPCION_DEL_NOMBRE = `De ${LARGO_DEL_NOMBRE_DE_FERIADO.minimo} a ${LARGO_DEL_NOMBRE_DE_FERIADO.maximo} caracteres, por ejemplo «Navidad».`;

/**
 * «Agregar feriado» (K.8; RN-117): un día de Chile que no cuenta en los plazos de soporte. La fecha
 * no cambia después: si quedó mal, el feriado se desactiva y se agrega el día correcto.
 */
export function FormularioDeFeriadoNuevo() {
  const router = useRouter();
  const formulario = useForm<z.input<typeof esquemaDeFeriadoNuevo>, unknown, FeriadoNuevo>({
    resolver: zodResolver(esquemaDeFeriadoNuevo),
    defaultValues: { fecha: '', nombre: '' },
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await agregarFeriado(datos);
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, ['fecha', 'nombre']);
      return;
    }
    toast.success('Se agregó el feriado.');
    router.push(`/administracion/feriados/${resultado.datos.id}`);
  });

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="max-w-xl space-y-4">
      <CampoTexto
        control={formulario.control}
        nombre="fecha"
        etiqueta="Fecha"
        tipo="date"
        descripcion="El día no cuenta en los plazos de respuesta y de solución. No cambia después."
      />
      <CampoTexto
        control={formulario.control}
        nombre="nombre"
        etiqueta="Nombre"
        descripcion={DESCRIPCION_DEL_NOMBRE}
      />
      <BotonEnviar enviando={formulario.formState.isSubmitting}>Agregar feriado</BotonEnviar>
    </form>
  );
}

/** «Guardar cambios» del nombre de un feriado. */
export function FormularioDeNombreDeFeriado({
  feriado,
}: {
  feriado: { id: string; version: number; nombre: string };
}) {
  const router = useRouter();
  const formulario = useForm<z.input<typeof esquemaDeEdicionDeFeriado>, unknown, EdicionDeFeriado>({
    resolver: zodResolver(esquemaDeEdicionDeFeriado),
    defaultValues: { id: feriado.id, version: feriado.version, nombre: feriado.nombre },
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await editarFeriado(datos);
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, ['nombre']);
      return;
    }
    toast.success('Se guardaron los cambios.');
    router.refresh();
  });

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="max-w-xl space-y-4">
      <CampoTexto
        control={formulario.control}
        nombre="nombre"
        etiqueta="Nombre"
        descripcion={DESCRIPCION_DEL_NOMBRE}
      />
      <BotonEnviar enviando={formulario.formState.isSubmitting}>Guardar cambios</BotonEnviar>
    </form>
  );
}

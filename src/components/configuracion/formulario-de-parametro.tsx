'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { BotonEnviar, CampoSeleccion, CampoTexto } from '@/components/comunes/formulario';
import { esquemaDeEdicionDeParametro } from '@/lib/configuracion';
import { editarParametro } from '@/server/acciones/configuracion';
import type { DetalleDeParametro } from '@/server/consultas/parametros';

type Datos = z.input<typeof esquemaDeEdicionDeParametro>;

/**
 * Cambio del valor de un parámetro (L.1, L.4, J.12). El campo depende del tipo: un número, sí o no,
 * una hora o una opción. El servidor revisa el rango y las reglas entre parámetros, y el valor nuevo
 * rige desde que se guarda.
 */
export function FormularioDeParametro({
  parametro,
}: {
  parametro: Pick<DetalleDeParametro, 'id' | 'version' | 'tipo' | 'rango' | 'opciones'> & {
    /** Valor vigente, como lo escribe el formulario. */
    valor: string;
  };
}) {
  const router = useRouter();
  const formulario = useForm<Datos, unknown, z.output<typeof esquemaDeEdicionDeParametro>>({
    resolver: zodResolver(esquemaDeEdicionDeParametro),
    defaultValues: { id: parametro.id, version: parametro.version, valor: parametro.valor },
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await editarParametro(datos);
    if (resultado.ok) {
      toast.success('Se guardó el parámetro. El valor nuevo rige desde ahora.');
      router.refresh();
      return;
    }
    aplicarErroresDeCampos(formulario, resultado.error, ['valor']);
  });

  const campo = {
    control: formulario.control,
    nombre: 'valor',
    etiqueta: 'Valor',
    descripcion: parametro.rango,
  } as const;

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="max-w-xl space-y-4">
      {parametro.tipo === 'BOOLEANO' || parametro.tipo === 'OPCION' ? (
        <CampoSeleccion {...campo} opciones={parametro.opciones} />
      ) : parametro.tipo === 'HORA' ? (
        <CampoTexto {...campo} tipo="time" />
      ) : (
        <CampoTexto {...campo} modoDeEntrada="numeric" />
      )}
      <BotonEnviar enviando={formulario.formState.isSubmitting}>Guardar valor</BotonEnviar>
    </form>
  );
}

'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { BotonEnviar, CampoSeleccion, CampoTexto } from '@/components/comunes/formulario';
import {
  CANTIDAD_MAXIMA_DE_UN_PLAZO,
  esquemaDeNivelDeServicio,
  OPCIONES_DE_UNIDAD_DE_PLAZO,
  type EdicionDeNivelDeServicio,
  type NivelDeServicioEscrito,
  type UnidadDePlazo,
} from '@/lib/niveles-de-servicio';
import type { NivelDeTicket } from '@/lib/tickets';
import { editarNivelDeServicio } from '@/server/acciones/niveles-de-servicio';

const CAMPOS = [
  'respuestaCantidad',
  'respuestaUnidad',
  'solucionCantidad',
  'solucionUnidad',
] as const;

const DESCRIPCION_DE_LA_CANTIDAD = `Un número entero de 1 a ${CANTIDAD_MAXIMA_DE_UN_PLAZO}.`;

/**
 * Plazos máximos de respuesta y de solución de un nivel de servicio (K.10 a K.13; RN-116). Rigen
 * para los tickets que se registren o se reclasifiquen después: los vencimientos ya calculados no
 * cambian.
 */
export function FormularioDeNivelDeServicio({
  nivel,
}: {
  nivel: {
    nivel: NivelDeTicket;
    version: number;
    respuestaCantidad: number;
    respuestaUnidad: UnidadDePlazo;
    solucionCantidad: number;
    solucionUnidad: UnidadDePlazo;
  };
}) {
  const router = useRouter();
  const formulario = useForm<NivelDeServicioEscrito, unknown, EdicionDeNivelDeServicio>({
    resolver: zodResolver(esquemaDeNivelDeServicio),
    defaultValues: {
      nivel: nivel.nivel,
      version: nivel.version,
      respuestaCantidad: String(nivel.respuestaCantidad),
      respuestaUnidad: nivel.respuestaUnidad,
      solucionCantidad: String(nivel.solucionCantidad),
      solucionUnidad: nivel.solucionUnidad,
    },
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await editarNivelDeServicio(datos);
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, CAMPOS);
      return;
    }
    toast.success('Se guardaron los plazos.');
    router.refresh();
  });

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="max-w-xl space-y-6">
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-medium">Respuesta máxima</legend>
        <CampoTexto
          control={formulario.control}
          nombre="respuestaCantidad"
          etiqueta="Plazo de respuesta"
          modoDeEntrada="numeric"
          descripcion={DESCRIPCION_DE_LA_CANTIDAD}
        />
        <CampoSeleccion
          control={formulario.control}
          nombre="respuestaUnidad"
          etiqueta="Unidad del plazo de respuesta"
          opciones={OPCIONES_DE_UNIDAD_DE_PLAZO}
        />
      </fieldset>
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-medium">Solución máxima</legend>
        <CampoTexto
          control={formulario.control}
          nombre="solucionCantidad"
          etiqueta="Plazo de solución"
          modoDeEntrada="numeric"
          descripcion={DESCRIPCION_DE_LA_CANTIDAD}
        />
        <CampoSeleccion
          control={formulario.control}
          nombre="solucionUnidad"
          etiqueta="Unidad del plazo de solución"
          opciones={OPCIONES_DE_UNIDAD_DE_PLAZO}
        />
      </fieldset>
      <BotonEnviar enviando={formulario.formState.isSubmitting}>Guardar cambios</BotonEnviar>
    </form>
  );
}

'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { BotonEnviar } from '@/components/comunes/formulario';
import {
  esquemaDePreferencias,
  MODOS_DE_CORREO,
  type ModoDeCorreo,
  type TipoDeAlerta,
} from '@/lib/alertas';
import { guardarPreferenciasDeNotificacion } from '@/server/acciones/alertas';

import { Casilla } from './casilla';

type Datos = z.input<typeof esquemaDePreferencias>;

export type PreferenciaDelFormulario = {
  tipo: TipoDeAlerta;
  nombre: string;
  descripcion: string;
  plataforma: boolean;
  correo: boolean;
  modoCorreo: ModoDeCorreo;
  regla: { activa: boolean; canalPlataforma: boolean; canalCorreo: boolean };
  plataformaObligatoria: boolean;
};

/** Lo que la regla del tipo cambia de la preferencia, si algo (RN-95). */
function avisoDeLaRegla({
  activa,
  canalPlataforma,
  canalCorreo,
}: PreferenciaDelFormulario['regla']) {
  if (!activa) return 'La administración desactivó esta alerta: hoy no se genera.';
  if (!canalPlataforma && !canalCorreo)
    return 'La administración desactivó los avisos de esta alerta: solo se ve en el centro de alertas.';
  if (!canalCorreo)
    return 'La administración desactivó el correo de esta alerta: no llega por correo.';
  if (!canalPlataforma)
    return 'La administración desactivó el aviso en la plataforma de esta alerta: solo llega por correo.';
  return null;
}

/**
 * Preferencias de notificación (O.14, T7.3): para cada tipo de alerta que le llega, si la persona la
 * recibe en la plataforma, por correo, y si el correo llega al momento o en el resumen diario de las
 * 08:00. Las alertas siguen en el centro de alertas aunque no reciba avisos.
 */
export function FormularioDePreferencias({
  preferencias,
}: {
  preferencias: PreferenciaDelFormulario[];
}) {
  const router = useRouter();
  const formulario = useForm<Datos, unknown, z.output<typeof esquemaDePreferencias>>({
    resolver: zodResolver(esquemaDePreferencias),
    defaultValues: {
      preferencias: preferencias.map(({ tipo, plataforma, correo, modoCorreo }) => ({
        tipo,
        plataforma,
        correo,
        modoCorreo,
      })),
    },
  });
  const valores = useWatch({ control: formulario.control, name: 'preferencias' });

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await guardarPreferenciasDeNotificacion(datos);
    if (resultado.ok) {
      toast.success(
        resultado.datos.cambiadas === 0
          ? 'No había cambios que guardar.'
          : 'Se guardaron sus preferencias. Rigen desde la próxima revisión de alertas.',
      );
      router.refresh();
      return;
    }
    // Un rechazo de la lista completa se muestra como mensaje.
    aplicarErroresDeCampos(formulario, resultado.error, []);
  });

  const cambiar = (
    indice: number,
    campo: 'plataforma' | 'correo' | 'modoCorreo',
    valor: boolean | ModoDeCorreo,
  ) =>
    formulario.setValue(`preferencias.${indice}.${campo}`, valor as never, { shouldDirty: true });

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="max-w-2xl space-y-4">
      {preferencias.map((preferencia, indice) => {
        const valor = valores[indice] ?? preferencia;
        const aviso = avisoDeLaRegla(preferencia.regla);
        const id = `preferencia-${preferencia.tipo.toLowerCase()}`;
        return (
          <fieldset key={preferencia.tipo} className="space-y-1 rounded-lg border p-4">
            <legend className="px-1 text-sm font-semibold">{preferencia.nombre}</legend>
            <p className="text-sm text-muted-foreground">{preferencia.descripcion}</p>
            {aviso && <p className="text-sm text-amber-700 dark:text-amber-400">{aviso}</p>}
            <Casilla
              id={`${id}-plataforma`}
              etiqueta="En la plataforma"
              descripcion={
                preferencia.plataformaObligatoria
                  ? 'Siempre llega en la plataforma: es un control de seguridad.'
                  : 'En la campana y en «Mis notificaciones».'
              }
              marcada={Boolean(valor.plataforma)}
              deshabilitada={preferencia.plataformaObligatoria}
              alCambiar={(marcada) => cambiar(indice, 'plataforma', marcada)}
            />
            <Casilla
              id={`${id}-correo`}
              etiqueta="Por correo"
              descripcion="A la dirección de su cuenta, con el enlace directo al registro."
              marcada={Boolean(valor.correo)}
              alCambiar={(marcada) => cambiar(indice, 'correo', marcada)}
            />
            <fieldset disabled={!valor.correo} className="space-y-1 pl-8 disabled:opacity-60">
              <legend className="text-sm text-muted-foreground">Cuándo llega el correo</legend>
              <div className="flex flex-col gap-x-6 sm:flex-row">
                {(Object.keys(MODOS_DE_CORREO) as ModoDeCorreo[]).map((modo) => (
                  <label
                    key={modo}
                    htmlFor={`${id}-${modo.toLowerCase()}`}
                    className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-1 text-sm has-disabled:cursor-default md:min-h-9"
                  >
                    <input
                      id={`${id}-${modo.toLowerCase()}`}
                      type="radio"
                      name={`${id}-modo`}
                      className="size-4 shrink-0 accent-primary"
                      checked={valor.modoCorreo === modo}
                      onChange={() => cambiar(indice, 'modoCorreo', modo)}
                    />
                    {MODOS_DE_CORREO[modo]}
                  </label>
                ))}
              </div>
            </fieldset>
          </fieldset>
        );
      })}
      <BotonEnviar enviando={formulario.formState.isSubmitting}>Guardar preferencias</BotonEnviar>
    </form>
  );
}

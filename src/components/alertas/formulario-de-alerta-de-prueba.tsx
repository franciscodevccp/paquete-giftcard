'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { BotonEnviar, CampoTexto } from '@/components/comunes/formulario';
import { esquemaDeAlertaDePrueba, type AlertaDePrueba } from '@/lib/alertas';
import { enviarAlertaDePrueba } from '@/server/acciones/correos';

type Datos = z.input<typeof esquemaDeAlertaDePrueba>;

/**
 * «Enviar alerta de prueba a mi correo» (O.14, T7.3): deja en la bandeja de salida una alerta de
 * prueba para el correo indicado, que se envía en el acto. Propone el correo de la cuenta. En la DEMO,
 * un destinatario fuera de los dominios permitidos queda bloqueado y registrado.
 */
export function FormularioDeAlertaDePrueba({ correo }: { correo: string }) {
  const router = useRouter();
  const formulario = useForm<Datos, unknown, AlertaDePrueba>({
    resolver: zodResolver(esquemaDeAlertaDePrueba),
    defaultValues: { para: correo },
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await enviarAlertaDePrueba(datos);
    if (resultado.ok) {
      const { estado, motivo } = resultado.datos;
      if (estado === 'BLOQUEADO_DEMO') {
        toast.warning(`La alerta de prueba quedó bloqueada y registrada. ${motivo ?? ''}`.trim());
      } else {
        toast.success(
          `Se pidió el envío de la alerta de prueba a ${datos.para}. Su estado aparece en la bandeja de salida.`,
        );
      }
      router.refresh();
      return;
    }
    aplicarErroresDeCampos(formulario, resultado.error, ['para']);
  });

  return (
    <form
      onSubmit={(evento) => void enviar(evento)}
      noValidate
      className="flex max-w-2xl flex-col gap-3 sm:flex-row sm:items-start"
    >
      <div className="min-w-0 flex-1">
        <CampoTexto
          control={formulario.control}
          nombre="para"
          etiqueta="Correo de destino"
          tipo="email"
          autoComplete="email"
          descripcion="Su casilla institucional, para comprobar que los correos de alerta le llegan."
        />
      </div>
      <div className="sm:pt-6">
        <BotonEnviar enviando={formulario.formState.isSubmitting} textoEnviando="Enviando…">
          Enviar alerta de prueba a mi correo
        </BotonEnviar>
      </div>
    </form>
  );
}

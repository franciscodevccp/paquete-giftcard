'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';

import { BotonEnviar, CampoTexto } from '@/components/comunes/formulario';
import { useFormularioListo } from '@/hooks/use-formulario-listo';
import { esquemaDeCambioDeClave, type DatosDeCambioDeClave } from '@/lib/acceso';
import { cambiarMiClave } from '@/server/acciones/acceso';

import { AvisoDeAcceso } from './pantalla-de-acceso';

const VACIO: DatosDeCambioDeClave = { actual: '', clave: '', confirmacion: '' };

/**
 * Cambio de la propia contraseña (B.7), en `/mi-cuenta` y en el cambio obligatorio de
 * `/cambiar-clave`. Pide la contraseña actual. Al guardar se cierran las demás sesiones y la acción
 * lleva a la pantalla siguiente, que confirma el cambio.
 */
export function FormularioDeCambioDeClave({ largoMinimo }: { largoMinimo: number }) {
  const listo = useFormularioListo();
  const [rechazo, setRechazo] = useState<string | null>(null);
  const esquema = esquemaDeCambioDeClave(largoMinimo);
  const formulario = useForm<DatosDeCambioDeClave, unknown, z.output<typeof esquema>>({
    resolver: zodResolver(esquema),
    defaultValues: VACIO,
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    setRechazo(null);
    const resultado = await cambiarMiClave(datos);
    if (resultado.ok) return;
    const { campos } = resultado.error;
    for (const campo of ['actual', 'clave', 'confirmacion'] as const) {
      const mensaje = campos?.[campo]?.[0];
      if (mensaje) formulario.setError(campo, { message: mensaje });
    }
    if (!campos) setRechazo(resultado.error.mensaje);
  });

  return (
    <form
      method="post"
      onSubmit={(evento) => void enviar(evento)}
      noValidate
      className="max-w-sm space-y-4"
    >
      {rechazo && <AvisoDeAcceso tipo="error">{rechazo}</AvisoDeAcceso>}
      <CampoTexto
        control={formulario.control}
        nombre="actual"
        etiqueta="Contraseña actual"
        tipo="password"
        autoComplete="current-password"
      />
      <CampoTexto
        control={formulario.control}
        nombre="clave"
        etiqueta="Contraseña nueva"
        descripcion={`Al menos ${largoMinimo} caracteres, distinta de su correo y de su nombre.`}
        tipo="password"
        autoComplete="new-password"
      />
      <CampoTexto
        control={formulario.control}
        nombre="confirmacion"
        etiqueta="Repita la contraseña nueva"
        tipo="password"
        autoComplete="new-password"
      />
      <BotonEnviar
        enviando={formulario.formState.isSubmitting}
        listo={listo}
        textoEnviando="Guardando…"
      >
        Cambiar contraseña
      </BotonEnviar>
    </form>
  );
}

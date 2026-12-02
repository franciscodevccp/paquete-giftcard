'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';

import { BotonEnviar, CampoTexto } from '@/components/comunes/formulario';
import { useFormularioListo } from '@/hooks/use-formulario-listo';
import { esquemaDeRecuperacion, RUTA_DE_INGRESO, type DatosDeRecuperacion } from '@/lib/acceso';
import { solicitarRecuperacionDeAcceso } from '@/server/acciones/acceso';

import { AvisoDeAcceso } from './pantalla-de-acceso';

/**
 * Formulario de `/recuperar-acceso` (B.7). La respuesta es la misma exista o no la cuenta: la
 * pantalla nunca dice si el correo está registrado.
 */
export function FormularioDeRecuperacion() {
  const listo = useFormularioListo();
  const [respuesta, setRespuesta] = useState<{ tipo: 'error' | 'exito'; texto: string } | null>(
    null,
  );
  const formulario = useForm<DatosDeRecuperacion, unknown, z.output<typeof esquemaDeRecuperacion>>({
    resolver: zodResolver(esquemaDeRecuperacion),
    defaultValues: { correo: '' },
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    setRespuesta(null);
    const resultado = await solicitarRecuperacionDeAcceso(datos);
    setRespuesta(
      resultado.ok
        ? { tipo: 'exito', texto: resultado.datos.mensaje }
        : { tipo: 'error', texto: resultado.error.mensaje },
    );
  });

  if (respuesta?.tipo === 'exito') {
    return (
      <div className="space-y-4">
        <AvisoDeAcceso tipo="exito">{respuesta.texto}</AvisoDeAcceso>
        <Link href={RUTA_DE_INGRESO} className="text-sm underline underline-offset-4">
          Volver a ingresar
        </Link>
      </div>
    );
  }

  return (
    <form method="post" onSubmit={(evento) => void enviar(evento)} noValidate className="space-y-4">
      {respuesta && <AvisoDeAcceso tipo="error">{respuesta.texto}</AvisoDeAcceso>}
      <CampoTexto
        control={formulario.control}
        nombre="correo"
        etiqueta="Correo"
        tipo="email"
        autoComplete="username"
      />
      <BotonEnviar
        enviando={formulario.formState.isSubmitting}
        listo={listo}
        textoEnviando="Enviando…"
      >
        Enviar enlace
      </BotonEnviar>
      <p className="text-sm">
        <Link href={RUTA_DE_INGRESO} className="underline underline-offset-4">
          Volver a ingresar
        </Link>
      </p>
    </form>
  );
}

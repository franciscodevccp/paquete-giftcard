'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';

import { BotonEnviar, CampoTexto } from '@/components/comunes/formulario';
import { useFormularioListo } from '@/hooks/use-formulario-listo';
import { esquemaDeIngreso, RUTA_DE_RECUPERACION, type DatosDeIngreso } from '@/lib/acceso';
import { ingresarALaPlataforma } from '@/server/acciones/acceso';

import { AvisoDeAcceso } from './pantalla-de-acceso';

/**
 * Formulario de `/ingresar` (B.5). Si el ingreso es correcto, la acción lleva a la pantalla pedida.
 * Si no, muestra el mensaje de la acción, que nunca dice cuál de los dos datos falló.
 *
 * El botón se activa recién cuando el formulario responde en el navegador, y el formulario declara
 * `method="post"`: la contraseña nunca viaja en la dirección de la página.
 */
export function FormularioDeIngreso({
  volver,
  avisoDeBloqueo,
}: {
  volver?: string;
  avisoDeBloqueo: string;
}) {
  const listo = useFormularioListo();
  const [rechazo, setRechazo] = useState<string | null>(null);
  const formulario = useForm<DatosDeIngreso, unknown, z.output<typeof esquemaDeIngreso>>({
    resolver: zodResolver(esquemaDeIngreso),
    defaultValues: { correo: '', clave: '', volver },
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    setRechazo(null);
    const resultado = await ingresarALaPlataforma(datos);
    if (resultado.ok) return;
    for (const [campo, mensajes] of Object.entries(resultado.error.campos ?? {})) {
      if (campo === 'correo' || campo === 'clave') {
        formulario.setError(campo, { message: mensajes[0] });
      }
    }
    setRechazo(resultado.error.mensaje);
    formulario.resetField('clave');
    formulario.setFocus('clave');
  });

  return (
    <form method="post" onSubmit={(evento) => void enviar(evento)} noValidate className="space-y-4">
      {rechazo && <AvisoDeAcceso tipo="error">{rechazo}</AvisoDeAcceso>}
      <CampoTexto
        control={formulario.control}
        nombre="correo"
        etiqueta="Correo"
        tipo="email"
        autoComplete="username"
      />
      <CampoTexto
        control={formulario.control}
        nombre="clave"
        etiqueta="Contraseña"
        tipo="password"
        autoComplete="current-password"
      />
      <BotonEnviar
        enviando={formulario.formState.isSubmitting}
        listo={listo}
        textoEnviando="Ingresando…"
      >
        Ingresar
      </BotonEnviar>
      <p className="text-sm">
        <Link href={RUTA_DE_RECUPERACION} className="underline underline-offset-4">
          ¿Olvidó su contraseña?
        </Link>
      </p>
      <p className="text-xs text-muted-foreground">{avisoDeBloqueo}</p>
    </form>
  );
}

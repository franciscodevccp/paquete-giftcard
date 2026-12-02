'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';

import { BotonEnviar, CampoTexto } from '@/components/comunes/formulario';
import {
  esquemaDeRestablecimiento,
  RUTA_DE_RECUPERACION,
  type DatosDeRestablecimiento,
} from '@/lib/acceso';
import { restablecerClaveDeAcceso } from '@/server/acciones/acceso';

import { AvisoDeAcceso } from './pantalla-de-acceso';

function suscribirAlFragmento(avisar: () => void) {
  window.addEventListener('hashchange', avisar);
  return () => window.removeEventListener('hashchange', avisar);
}

/** Código del enlace, que viaja después de `#`: el navegador nunca lo envía al servidor. */
function useCodigoDelEnlace(): string | null {
  return useSyncExternalStore(
    suscribirAlFragmento,
    () => new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '',
    () => null,
  );
}

/** Formulario de `/restablecer-clave` (B.7): la contraseña nueva, con el código del enlace. */
export function FormularioDeRestablecimiento({ largoMinimo }: { largoMinimo: number }) {
  const token = useCodigoDelEnlace();
  // Todavía en el servidor, o recién llegando al navegador.
  if (token === null) return null;
  if (!token) {
    return (
      <div className="space-y-4">
        <AvisoDeAcceso tipo="error">
          El enlace no es válido o ya venció. Pida uno nuevo en «¿Olvidó su contraseña?».
        </AvisoDeAcceso>
        <Link href={RUTA_DE_RECUPERACION} className="text-sm underline underline-offset-4">
          Pedir un enlace nuevo
        </Link>
      </div>
    );
  }
  return <FormularioDeClaveNueva token={token} largoMinimo={largoMinimo} />;
}

function FormularioDeClaveNueva({ token, largoMinimo }: { token: string; largoMinimo: number }) {
  const [rechazo, setRechazo] = useState<string | null>(null);
  const esquema = esquemaDeRestablecimiento(largoMinimo);
  const formulario = useForm<DatosDeRestablecimiento, unknown, z.output<typeof esquema>>({
    resolver: zodResolver(esquema),
    defaultValues: { token, clave: '', confirmacion: '' },
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    setRechazo(null);
    const resultado = await restablecerClaveDeAcceso(datos);
    if (resultado.ok) return;
    const { campos } = resultado.error;
    if (campos?.clave?.[0]) formulario.setError('clave', { message: campos.clave[0] });
    setRechazo(resultado.error.mensaje);
  });

  return (
    <form method="post" onSubmit={(evento) => void enviar(evento)} noValidate className="space-y-4">
      {rechazo && <AvisoDeAcceso tipo="error">{rechazo}</AvisoDeAcceso>}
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
      <BotonEnviar enviando={formulario.formState.isSubmitting} textoEnviando="Guardando…">
        Guardar contraseña
      </BotonEnviar>
    </form>
  );
}

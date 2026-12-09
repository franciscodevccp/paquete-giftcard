'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { DialogoConFormulario } from '@/components/comunes/dialogo-con-formulario';
import { DialogoConfirmacion } from '@/components/comunes/dialogo-confirmacion';
import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { CampoAreaDeTexto, CampoTexto } from '@/components/comunes/formulario';
import { Button } from '@/components/ui/button';
import {
  esquemaDeAutorizacion,
  esquemaDeCancelacion,
  type EntradaDeAutorizacion,
  type EntradaDeCancelacion,
  type EstadoDeAviso,
} from '@/lib/mantenciones';
import {
  cancelarAviso,
  finalizarMantencion,
  registrarAutorizacion,
} from '@/server/acciones/mantenciones';

export type AvisoParaAcciones = {
  id: string;
  version: number;
  titulo: string;
  estado: EstadoDeAviso;
  autorizada: boolean;
};

/** «Registrar autorización»: quién autorizó la mantención en el Servicio, antes del inicio. */
function RegistrarAutorizacion({ aviso }: { aviso: AvisoParaAcciones }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const vacio = { id: aviso.id, version: aviso.version, autorizadaPor: '' };
  const formulario = useForm<z.input<typeof esquemaDeAutorizacion>, unknown, EntradaDeAutorizacion>(
    { resolver: zodResolver(esquemaDeAutorizacion), defaultValues: vacio },
  );
  const enviando = formulario.formState.isSubmitting;

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await registrarAutorizacion(datos);
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, ['autorizadaPor']);
      return;
    }
    toast.success('Se registró la autorización de la mantención.');
    setAbierto(false);
    router.refresh();
  });

  return (
    <DialogoConFormulario
      boton="Registrar autorización"
      titulo="Registrar autorización"
      descripcion="Sin autorización, el tiempo de la mantención cuenta como no disponible en el informe mensual."
      abierto={abierto}
      cambiarApertura={(valor) => {
        if (enviando) return;
        setAbierto(valor);
        if (!valor) formulario.reset(vacio);
      }}
      enviar={enviar}
      enviando={enviando}
      textoEnviar="Registrar autorización"
      textoEnviando="Registrando…"
    >
      <CampoTexto
        control={formulario.control}
        nombre="autorizadaPor"
        etiqueta="Autorizada por"
        descripcion="Quién la autorizó en el Servicio y cómo. De 5 a 300 caracteres."
      />
    </DialogoConFormulario>
  );
}

/** «Cancelar aviso»: la mantención programada no se hará. No se puede deshacer. */
function CancelarAviso({ aviso }: { aviso: AvisoParaAcciones }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const vacio = { id: aviso.id, version: aviso.version, motivo: '' };
  const formulario = useForm<z.input<typeof esquemaDeCancelacion>, unknown, EntradaDeCancelacion>({
    resolver: zodResolver(esquemaDeCancelacion),
    defaultValues: vacio,
  });
  const enviando = formulario.formState.isSubmitting;

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await cancelarAviso(datos);
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, ['motivo']);
      return;
    }
    toast.success('Se canceló el aviso de mantención.');
    setAbierto(false);
    router.refresh();
  });

  return (
    <DialogoConFormulario
      boton="Cancelar aviso"
      titulo="Cancelar aviso"
      descripcion={`«${aviso.titulo}» deja de mostrarse en la franja y no cuenta como mantención. No se puede deshacer: para otra fecha, publique un aviso nuevo.`}
      abierto={abierto}
      cambiarApertura={(valor) => {
        if (enviando) return;
        setAbierto(valor);
        if (!valor) formulario.reset(vacio);
      }}
      enviar={enviar}
      enviando={enviando}
      textoEnviar="Cancelar aviso"
      textoEnviando="Cancelando…"
      destructiva
    >
      <CampoAreaDeTexto
        control={formulario.control}
        nombre="motivo"
        etiqueta="Motivo"
        descripcion="Por qué no se hará la mantención. De 10 a 500 caracteres."
        largoMaximo={500}
      />
    </DialogoConFormulario>
  );
}

/** «Finalizar mantención»: terminó antes del fin avisado. */
function FinalizarMantencion({ aviso }: { aviso: AvisoParaAcciones }) {
  const router = useRouter();
  return (
    <DialogoConfirmacion
      titulo="Finalizar mantención"
      descripcion={`«${aviso.titulo}» termina ahora: deja de mostrarse en la franja, y el tiempo que sigue vuelve a contar en la disponibilidad. No se puede deshacer.`}
      textoConfirmar="Finalizar mantención"
      destructiva
      alConfirmar={async () => {
        const resultado = await finalizarMantencion({ id: aviso.id, version: aviso.version });
        if (!resultado.ok) return resultado.error.mensaje;
        toast.success('Se finalizó la mantención.');
        router.refresh();
      }}
    >
      <Button type="button" variant="outline" className="min-h-11 sm:min-h-9">
        Finalizar mantención
      </Button>
    </DialogoConfirmacion>
  );
}

/**
 * Acciones de la ficha de un aviso (K.16, K.17), según su estado: autorizar y cancelar una
 * mantención programada, y finalizar una en curso. El servidor revisa lo mismo al recibir cada una.
 */
export function AccionesDelAviso({ aviso }: { aviso: AvisoParaAcciones }) {
  // La versión en la clave rehace los diálogos con la versión nueva después de cada cambio.
  return (
    <div key={aviso.version} className="flex flex-wrap gap-2">
      {aviso.estado === 'PROGRAMADO' && !aviso.autorizada && (
        <RegistrarAutorizacion aviso={aviso} />
      )}
      {aviso.estado === 'PROGRAMADO' && <CancelarAviso aviso={aviso} />}
      {aviso.estado === 'EN_CURSO' && <FinalizarMantencion aviso={aviso} />}
    </div>
  );
}

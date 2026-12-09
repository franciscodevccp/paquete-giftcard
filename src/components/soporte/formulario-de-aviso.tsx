'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { BotonEnviar, CampoAreaDeTexto, CampoTexto } from '@/components/comunes/formulario';
import { leerFechaYHoraDeChile } from '@/lib/fechas';
import {
  esquemaDeAviso,
  HORAS_DE_ANTICIPACION,
  quedaFueraDePlazo,
  type EntradaDeAviso,
} from '@/lib/mantenciones';
import { publicarAviso } from '@/server/acciones/mantenciones';

const CAMPOS = ['titulo', 'mensaje', 'inicio', 'fin', 'autorizadaPor', 'justificacion'] as const;

/**
 * «Publicar aviso» (K.16, K.17; RN-122): la ventana de la mantención en hora de Chile, su mensaje y,
 * si corresponde, la autorización del Servicio y la justificación. Mientras se escribe el inicio,
 * avisa si quedará «Fuera de plazo»; el servidor decide con su propia hora, y también si la ventana
 * toca el horario laboral.
 */
export function FormularioDeAviso() {
  const router = useRouter();
  const formulario = useForm<z.input<typeof esquemaDeAviso>, unknown, EntradaDeAviso>({
    resolver: zodResolver(esquemaDeAviso),
    defaultValues: {
      titulo: '',
      mensaje: '',
      inicio: '',
      fin: '',
      autorizadaPor: '',
      justificacion: '',
    },
  });
  const inicio = useWatch({ control: formulario.control, name: 'inicio' });
  const inicioLeido = inicio ? leerFechaYHoraDeChile(inicio) : null;
  const fueraDePlazo = inicioLeido !== null && quedaFueraDePlazo(inicioLeido, new Date());

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await publicarAviso(datos);
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, CAMPOS);
      return;
    }
    toast.success('Se publicó el aviso de mantención.');
    router.push(`/administracion/avisos/${resultado.datos.id}`);
  });

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="max-w-2xl space-y-4">
      <CampoTexto
        control={formulario.control}
        nombre="titulo"
        etiqueta="Título"
        descripcion="De 5 a 150 caracteres, por ejemplo «Actualización de la plataforma»."
      />
      <CampoAreaDeTexto
        control={formulario.control}
        nombre="mensaje"
        etiqueta="Mensaje"
        descripcion="Lo que verán todos los usuarios en la franja superior: qué no estará disponible. De 10 a 500 caracteres."
        largoMaximo={500}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoTexto
          control={formulario.control}
          nombre="inicio"
          etiqueta="Inicio"
          tipo="datetime-local"
          descripcion="Fecha y hora de Chile."
        />
        <CampoTexto
          control={formulario.control}
          nombre="fin"
          etiqueta="Fin"
          tipo="datetime-local"
          descripcion="Fecha y hora de Chile, hasta 72 horas después del inicio."
        />
      </div>
      {fueraDePlazo && (
        <p
          role="status"
          className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950"
        >
          Faltan menos de {HORAS_DE_ANTICIPACION} horas para el inicio: el aviso quedará «Fuera de
          plazo» y debe justificarlo.
        </p>
      )}
      <CampoTexto
        control={formulario.control}
        nombre="autorizadaPor"
        etiqueta="Autorizada por (opcional)"
        descripcion="Quién autorizó la mantención en el Servicio y cómo, por ejemplo «Jefatura de TI, correo del 10-12-2026». Si aún no está autorizada, regístrelo después en el aviso, antes del inicio."
      />
      <CampoAreaDeTexto
        control={formulario.control}
        nombre="justificacion"
        etiqueta="Justificación"
        descripcion="Obligatoria si faltan menos de 48 horas para el inicio o si la mantención toca el horario laboral de soporte. Queda como constancia. De 10 a 500 caracteres."
        largoMaximo={500}
      />
      <BotonEnviar enviando={formulario.formState.isSubmitting} textoEnviando="Publicando…">
        Publicar aviso
      </BotonEnviar>
    </form>
  );
}

'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { Controller, useForm, type FieldValues, type UseFormReturn } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { DialogoConFormulario } from '@/components/comunes/dialogo-con-formulario';
import { CampoAreaDeTexto } from '@/components/comunes/formulario';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ARCHIVOS_ACEPTADOS, problemaDelArchivoElegido } from '@/lib/documentos';
import { motivoEscrito } from '@/lib/estados-de-tarjeta';
import { LARGO_MAXIMO_DE_MOTIVO } from '@/lib/validaciones';
import { anularDocumento, anularRespaldo } from '@/server/acciones/documentos';
import type { ResultadoDeAccion } from '@/server/errores';

/** El documento que se cambia desde su ficha (T8.2: I.8, RN-101). */
type DocumentoQueCambia = { id: string; nombre: string; numeroVersion: number };

/** Abre y cierra el diálogo; al cerrarlo, lo limpia. */
function useDialogo<D extends FieldValues, S>(
  formulario: UseFormReturn<D, unknown, S>,
  inicial: D,
) {
  const [abierto, setAbierto] = useState(false);
  const enviando = formulario.formState.isSubmitting;
  return {
    abierto,
    enviando,
    cerrar() {
      setAbierto(false);
      formulario.reset(inicial);
    },
    cambiarApertura(valor: boolean) {
      if (enviando) return;
      setAbierto(valor);
      if (!valor) formulario.reset(inicial);
    },
  };
}

const formularioDeVersion = z.object({
  // Vacío mientras no se elige: el esquema lo exige y entrega el archivo.
  archivo: z
    .custom<File | null>((valor) => typeof File !== 'undefined' && valor instanceof File, {
      error: 'Elija el archivo de la versión nueva.',
    })
    .transform((valor) => valor as File),
  motivo: motivoEscrito,
});

type DatosDeLaVersion = z.input<typeof formularioDeVersion>;
type VersionValidada = z.output<typeof formularioDeVersion>;

/**
 * Envía la versión nueva a `POST /api/documentos/[id]/versiones`, que aplica las reglas de la carga
 * (RN-97 a RN-100) y responde el resultado de la acción.
 */
async function enviarVersion(
  id: string,
  datos: VersionValidada,
): Promise<ResultadoDeAccion<{ id: string }> | string> {
  const formulario = new FormData();
  formulario.set('archivo', datos.archivo);
  formulario.set('motivo', datos.motivo);
  let respuesta: Response;
  try {
    respuesta = await fetch(`/api/documentos/${id}/versiones`, {
      method: 'POST',
      body: formulario,
    });
  } catch {
    return 'No se pudo enviar el archivo: revise su conexión e intente de nuevo.';
  }
  if (!respuesta.headers.get('content-type')?.includes('application/json')) {
    // Un rechazo que no viene de la plataforma, como el límite de tamaño del servidor web.
    return respuesta.status === 413
      ? 'El archivo pesa más de lo que admite la plataforma. Elija uno más liviano.'
      : 'No se pudo guardar el archivo. Intente de nuevo.';
  }
  return (await respuesta.json()) as ResultadoDeAccion<{ id: string }>;
}

/**
 * «Nueva versión» (RN-101): el archivo nuevo, con las reglas de la carga, y el motivo. La versión
 * anterior queda «Reemplazado», y la pantalla abre la ficha de la nueva.
 */
export function NuevaVersionDeDocumento({
  documento,
  tamanoMaximoMb,
}: {
  documento: DocumentoQueCambia;
  tamanoMaximoMb: number;
}) {
  const router = useRouter();
  const inicial: DatosDeLaVersion = { archivo: null, motivo: '' };
  const formulario = useForm<DatosDeLaVersion, unknown, VersionValidada>({
    resolver: zodResolver(formularioDeVersion),
    defaultValues: inicial,
  });
  const dialogo = useDialogo(formulario, inicial);
  const numero = documento.numeroVersion + 1;
  const enviar = formulario.handleSubmit(async (datos) => {
    const problema = problemaDelArchivoElegido(datos.archivo, tamanoMaximoMb);
    if (problema) {
      formulario.setError('archivo', { message: problema }, { shouldFocus: true });
      return;
    }
    const resultado = await enviarVersion(documento.id, datos);
    if (typeof resultado === 'string') {
      formulario.setError('archivo', { message: resultado }, { shouldFocus: true });
      return;
    }
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, ['archivo', 'motivo']);
      return;
    }
    toast.success(`Se cargó la versión ${numero} de «${documento.nombre}».`);
    dialogo.cerrar();
    router.push(`/documentos/${resultado.datos.id}`);
  });
  return (
    <DialogoConFormulario
      boton="Nueva versión"
      titulo="Nueva versión del documento"
      descripcion={`El archivo nuevo será la versión ${numero} de «${documento.nombre}», con el mismo tipo de documento y el mismo registro. La versión ${documento.numeroVersion} queda reemplazada y sigue disponible en «Versiones».`}
      abierto={dialogo.abierto}
      cambiarApertura={dialogo.cambiarApertura}
      enviar={enviar}
      enviando={dialogo.enviando}
      textoEnviar="Cargar versión"
      textoEnviando="Cargando…"
    >
      <CampoDeArchivo formulario={formulario} tamanoMaximoMb={tamanoMaximoMb} />
      <CampoAreaDeTexto
        control={formulario.control}
        nombre="motivo"
        etiqueta="Motivo"
        descripcion="Por qué se reemplaza el archivo: al menos 10 caracteres."
        largoMaximo={LARGO_MAXIMO_DE_MOTIVO}
      />
    </DialogoConFormulario>
  );
}

/** El archivo de la versión nueva, revisado en el navegador al elegirlo (el servidor lo revisa igual). */
function CampoDeArchivo({
  formulario,
  tamanoMaximoMb,
}: {
  formulario: UseFormReturn<DatosDeLaVersion, unknown, VersionValidada>;
  tamanoMaximoMb: number;
}) {
  const id = useId();
  return (
    <Controller
      control={formulario.control}
      name="archivo"
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid}>
          <FieldLabel htmlFor={id}>Archivo</FieldLabel>
          <Input
            id={id}
            ref={field.ref}
            name={field.name}
            type="file"
            accept={ARCHIVOS_ACEPTADOS}
            aria-invalid={fieldState.invalid}
            onBlur={field.onBlur}
            onChange={(evento) => {
              const archivo = evento.target.files?.[0] ?? null;
              field.onChange(archivo);
              const problema = archivo && problemaDelArchivoElegido(archivo, tamanoMaximoMb);
              if (problema) formulario.setError('archivo', { message: problema });
              else formulario.clearErrors('archivo');
            }}
          />
          <FieldDescription>
            Una imagen JPEG, PNG o WebP, o un PDF, de hasta {tamanoMaximoMb} MB.
          </FieldDescription>
          {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
        </Field>
      )}
    />
  );
}

const formularioDeAnulacion = z.object({ motivo: motivoEscrito });

type DatosDelMotivo = z.input<typeof formularioDeAnulacion>;
type MotivoValidado = z.output<typeof formularioDeAnulacion>;

/**
 * «Anular» (RN-101): con motivo. El documento sigue en el repositorio y en su ficha, «Anulado», y ya
 * no recibe versiones nuevas. Un respaldo usa la acción de quien rinde.
 */
export function AnularDocumento({
  documento,
  como,
}: {
  documento: DocumentoQueCambia;
  como: 'DOCUMENTO' | 'RESPALDO';
}) {
  const router = useRouter();
  const inicial: DatosDelMotivo = { motivo: '' };
  const formulario = useForm<DatosDelMotivo, unknown, MotivoValidado>({
    resolver: zodResolver(formularioDeAnulacion),
    defaultValues: inicial,
  });
  const dialogo = useDialogo(formulario, inicial);
  const enviar = formulario.handleSubmit(async (datos) => {
    const anular = como === 'RESPALDO' ? anularRespaldo : anularDocumento;
    const resultado = await anular({ documentoId: documento.id, motivo: datos.motivo });
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, ['motivo']);
      return;
    }
    toast.success(`Se anuló «${documento.nombre}».`);
    dialogo.cerrar();
    router.refresh();
  });
  return (
    <DialogoConFormulario
      boton="Anular"
      titulo={como === 'RESPALDO' ? 'Anular el respaldo' : 'Anular el documento'}
      descripcion={`«${documento.nombre}» quedará anulado: sigue en el repositorio y en su ficha, con su motivo, y ya no recibe versiones nuevas.${como === 'RESPALDO' ? ' Deja de contarse entre los respaldos.' : ''} No se puede deshacer.`}
      abierto={dialogo.abierto}
      cambiarApertura={dialogo.cambiarApertura}
      enviar={enviar}
      enviando={dialogo.enviando}
      textoEnviar="Anular"
      textoEnviando="Anulando…"
      destructiva
    >
      <CampoAreaDeTexto
        control={formulario.control}
        nombre="motivo"
        etiqueta="Motivo"
        descripcion="Por qué se anula: al menos 10 caracteres."
        largoMaximo={LARGO_MAXIMO_DE_MOTIVO}
      />
    </DialogoConFormulario>
  );
}

'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { DialogoConFormulario } from '@/components/comunes/dialogo-con-formulario';
import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { CampoSeleccion, CampoTexto } from '@/components/comunes/formulario';
import { cantidadDeTarjetas, esquemaDeEntrega, fechaLimiteDeRendicion } from '@/lib/asignaciones';
import { formatearFechaCalendario } from '@/lib/formato';
import { aFechaSinHora } from '@/lib/tarjetas';
import { registrarEntrega } from '@/server/acciones/asignaciones';
import type { DatosParaEntregar } from '@/server/consultas/asignaciones';

/* El diálogo valida solo sus campos. La asignación y su versión las agrega el envío desde el detalle. */
const formulario = esquemaDeEntrega.omit({ asignacionId: true, version: true });

type Datos = z.input<typeof formulario>;
type Entrega = z.output<typeof formulario>;

const CAMPOS = ['fechaEntrega', 'entregadoPorId'] as const;

/** Un día «aaaa-mm-dd» como se muestra: «dd-mm-aaaa». */
function diaVisible(dia: string): string {
  return formatearFechaCalendario(aFechaSinHora(dia));
}

/**
 * «Registrar entrega» (D.3; RN-30, S-04): la fecha de entrega y quién entrega. Quién recibe es el
 * responsable de la asignación y no se cambia. Las tarjetas quedan a cargo del responsable y corre
 * su plazo de rendición, que el diálogo anticipa con el plazo vigente. No se puede deshacer: para
 * corregirla, se anula la asignación.
 */
export function RegistrarEntrega({
  asignacion,
  opciones,
}: {
  asignacion: { id: string; folio: string; version: number; tarjetas: number };
  opciones: DatosParaEntregar;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const inicial: Datos = { fechaEntrega: opciones.hoy, entregadoPorId: opciones.porOmision };
  const datos = useForm<Datos, unknown, Entrega>({
    resolver: zodResolver(formulario),
    defaultValues: inicial,
  });
  const enviando = datos.formState.isSubmitting;
  const fecha = useWatch({ control: datos.control, name: 'fechaEntrega' });
  const limite = /^\d{4}-\d{2}-\d{2}$/.test(fecha)
    ? fechaLimiteDeRendicion(fecha, opciones.plazoDias)
    : null;

  const enviar = datos.handleSubmit(async (elegido) => {
    const resultado = await registrarEntrega({
      ...elegido,
      asignacionId: asignacion.id,
      version: asignacion.version,
    });
    if (!resultado.ok) {
      aplicarErroresDeCampos(datos, resultado.error, CAMPOS);
      return;
    }
    const registrada = resultado.datos;
    toast.success(
      `Se registró la entrega de la asignación ${registrada.folio}. Plazo de rendición: hasta el ${diaVisible(registrada.fechaLimiteRendicion)}.`,
    );
    setAbierto(false);
    datos.reset(inicial);
    router.refresh();
  });

  const tarjetas =
    asignacion.tarjetas === 1
      ? 'La tarjeta queda'
      : `Las ${cantidadDeTarjetas(asignacion.tarjetas)} quedan`;

  return (
    <DialogoConFormulario
      boton="Registrar entrega"
      titulo={`Registrar la entrega de la asignación ${asignacion.folio}`}
      descripcion={`${tarjetas} a cargo de ${opciones.recibe} y empieza a correr el plazo de rendición. No se puede deshacer: si hay un error, se anula la asignación y se asigna de nuevo.`}
      abierto={abierto}
      cambiarApertura={(valor) => {
        if (enviando) return;
        setAbierto(valor);
        if (!valor) datos.reset(inicial);
      }}
      enviar={enviar}
      enviando={enviando}
      textoEnviar="Registrar entrega"
      textoEnviando="Registrando…"
    >
      <CampoTexto
        control={datos.control}
        nombre="fechaEntrega"
        etiqueta="Fecha de entrega"
        tipo="date"
        descripcion={
          opciones.minimo === opciones.hoy
            ? 'La asignación es de hoy: la entrega también.'
            : `Desde el ${diaVisible(opciones.minimo)}, día de la asignación, hasta hoy.`
        }
      />
      <CampoSeleccion
        control={datos.control}
        nombre="entregadoPorId"
        etiqueta="Quién entrega"
        opciones={opciones.personas}
        textoVacio={
          opciones.personas.length === 0 ? 'No hay personas que puedan entregar' : 'Seleccione'
        }
        descripcion="Una persona de la unidad que custodia las tarjetas o de una unidad superior."
      />
      <div className="space-y-1 text-sm">
        <p className="font-medium">Quién recibe</p>
        <p className="break-words">{opciones.recibe}</p>
        <p className="text-muted-foreground">El responsable de la asignación.</p>
      </div>
      <p className="rounded-md bg-muted px-3 py-2 text-sm" aria-live="polite">
        {limite
          ? `Plazo de rendición: hasta el ${diaVisible(limite)} (${opciones.plazoDias} días corridos desde la entrega).`
          : `Plazo de rendición: ${opciones.plazoDias} días corridos desde la entrega.`}
      </p>
    </DialogoConFormulario>
  );
}

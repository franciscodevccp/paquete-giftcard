'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { DialogoConFormulario } from '@/components/comunes/dialogo-con-formulario';
import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { CampoSeleccion } from '@/components/comunes/formulario';
import { CampoDeDetalle } from '@/components/tarjetas/acciones-de-tarjeta';
import { cantidadDeTarjetas, esquemaDeAnulacionDeAsignacion } from '@/lib/asignaciones';
import { anularAsignacion } from '@/server/acciones/asignaciones';
import type { OpcionDeMotivo } from '@/server/consultas/tarjetas';

/* El diálogo valida solo sus campos. La asignación y su versión las agrega el envío desde el detalle. */
const formulario = esquemaDeAnulacionDeAsignacion.omit({ asignacionId: true, version: true });

type Datos = z.input<typeof formulario>;
type Anulacion = z.output<typeof formulario>;

const CAMPOS = ['motivoId', 'detalle'] as const;
const SIN_MOTIVO: Datos = { motivoId: '', detalle: '' };

/**
 * Lo que queda en la unidad de origen después de anular: «2 tarjetas quedan disponibles y 1 tarjeta
 * sigue vencida». Solo con alguna tarjeta Vencida (revisión de T3.3).
 */
function enLaUnidadDeOrigen(tarjetas: number, vencidas: number): string {
  const disponibles = tarjetas - vencidas;
  const quedan =
    disponibles === 1
      ? '1 tarjeta queda disponible'
      : `${cantidadDeTarjetas(disponibles)} quedan disponibles`;
  const siguen =
    vencidas === 1 ? '1 tarjeta sigue vencida' : `${cantidadDeTarjetas(vencidas)} siguen vencidas`;
  return disponibles === 0 ? siguen : `${quedan} y ${siguen}`;
}

/**
 * «Anular asignación» (RN-08, RN-33): sus tarjetas vuelven a Disponible en la unidad de origen, con un
 * motivo del catálogo; una Vencida vuelve a la unidad de origen y sigue Vencida (revisión de T3.3). Si
 * ya se entregaron, dejan de estar a cargo del responsable (T3.3). No se puede deshacer; las tarjetas
 * disponibles se pueden asignar de nuevo.
 */
export function AnularAsignacion({
  asignacion,
  vencidas,
  entregada,
  motivos,
}: {
  asignacion: { id: string; folio: string; version: number; tarjetas: number };
  /** Cuántas de sus tarjetas vigentes están Vencidas. */
  vencidas: number;
  /** Las tarjetas ya se entregaron al responsable. */
  entregada: boolean;
  motivos: readonly OpcionDeMotivo[];
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const datos = useForm<Datos, unknown, Anulacion>({
    resolver: zodResolver(formulario),
    defaultValues: SIN_MOTIVO,
  });
  const enviando = datos.formState.isSubmitting;

  const enviar = datos.handleSubmit(async (elegido) => {
    const resultado = await anularAsignacion({
      ...elegido,
      asignacionId: asignacion.id,
      version: asignacion.version,
    });
    if (!resultado.ok) {
      aplicarErroresDeCampos(datos, resultado.error, CAMPOS);
      return;
    }
    const { folio, tarjetas, vencidas: vencidasAlAnular } = resultado.datos;
    toast.success(
      vencidasAlAnular > 0
        ? `Se anuló la asignación ${folio}. En la unidad de origen, ${enLaUnidadDeOrigen(tarjetas, vencidasAlAnular)}.`
        : tarjetas === 1
          ? `Se anuló la asignación ${folio}. Su tarjeta volvió a estar disponible.`
          : `Se anuló la asignación ${folio}. Sus ${cantidadDeTarjetas(tarjetas)} volvieron a estar disponibles.`,
    );
    setAbierto(false);
    datos.reset(SIN_MOTIVO);
    router.refresh();
  });

  return (
    <DialogoConFormulario
      boton="Anular asignación"
      titulo={`Anular la asignación ${asignacion.folio}`}
      descripcion={
        vencidas > 0
          ? `Las tarjetas vuelven a la unidad de origen: ${enLaUnidadDeOrigen(asignacion.tarjetas, vencidas)}${entregada ? '. Dejan de estar a cargo del responsable y pierden su plazo de rendición' : ''}. La asignación queda anulada. No se puede deshacer.`
          : `${asignacion.tarjetas === 1 ? 'Su tarjeta vuelve a estar disponible' : `Sus ${cantidadDeTarjetas(asignacion.tarjetas)} vuelven a estar disponibles`} en la unidad de origen${entregada ? ', dejan de estar a cargo del responsable y pierden su plazo de rendición' : ''}, y la asignación queda anulada. No se puede deshacer.`
      }
      abierto={abierto}
      cambiarApertura={(valor) => {
        if (enviando) return;
        setAbierto(valor);
        if (!valor) datos.reset(SIN_MOTIVO);
      }}
      enviar={enviar}
      enviando={enviando}
      textoEnviar="Anular asignación"
      textoEnviando="Anulando…"
      destructiva
    >
      <CampoSeleccion
        control={datos.control}
        nombre="motivoId"
        etiqueta="Motivo"
        opciones={motivos}
      />
      <CampoDeDetalle control={datos.control} motivos={motivos} />
    </DialogoConFormulario>
  );
}

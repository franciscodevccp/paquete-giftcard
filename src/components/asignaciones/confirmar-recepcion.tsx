'use client';

import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { DialogoConfirmacion } from '@/components/comunes/dialogo-confirmacion';
import { Button } from '@/components/ui/button';
import { cantidadDeTarjetas } from '@/lib/asignaciones';
import { confirmarRecepcion } from '@/server/acciones/asignaciones';

/**
 * «Confirmar recepción» (D.3, RN-31): quien recibió las tarjetas confirma que las tiene. No pide
 * datos: queda la fecha y hora de la confirmación. No se puede deshacer.
 */
export function ConfirmarRecepcion({
  asignacion,
}: {
  asignacion: { id: string; folio: string; version: number; tarjetas: number };
}) {
  const router = useRouter();
  const tarjetas =
    asignacion.tarjetas === 1 ? 'la tarjeta' : `las ${cantidadDeTarjetas(asignacion.tarjetas)}`;

  return (
    <DialogoConfirmacion
      titulo={`Confirmar la recepción de la asignación ${asignacion.folio}`}
      descripcion={`Confirma que recibió ${tarjetas} de esta asignación. Queda registrada la fecha y hora de la confirmación, y no se puede deshacer.`}
      textoConfirmar="Confirmar recepción"
      alConfirmar={async () => {
        const resultado = await confirmarRecepcion({
          asignacionId: asignacion.id,
          version: asignacion.version,
        });
        if (!resultado.ok) return resultado.error.mensaje;
        toast.success(`Se confirmó la recepción de la asignación ${resultado.datos.folio}.`);
        router.refresh();
      }}
    >
      <Button type="button" className="min-h-11 sm:min-h-9">
        Confirmar recepción
      </Button>
    </DialogoConfirmacion>
  );
}

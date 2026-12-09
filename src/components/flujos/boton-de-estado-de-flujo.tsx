'use client';

import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { DialogoConfirmacion } from '@/components/comunes/dialogo-confirmacion';
import { Button } from '@/components/ui/button';
import { cambiarEstadoDeFlujo } from '@/server/acciones/flujos';

/**
 * Desactivar o reactivar un flujo de aprobación, con confirmación. Desactivarlo no borra su historia
 * ni cambia las rendiciones ya enviadas, que conservan sus niveles: solo deja de elegirse al enviar.
 */
export function BotonDeEstadoDeFlujo({
  id,
  version,
  activo,
  nombre,
}: {
  id: string;
  version: number;
  activo: boolean;
  nombre: string;
}) {
  const router = useRouter();
  const accion = activo ? 'Desactivar' : 'Reactivar';

  return (
    <DialogoConfirmacion
      titulo={`${accion} el flujo`}
      descripcion={
        activo
          ? `«${nombre}» dejará de aplicarse a las rendiciones que se envíen. Las ya enviadas siguen con sus niveles. Su historia se conserva y se puede reactivar.`
          : `«${nombre}» volverá a aplicarse a las rendiciones que se envíen y cumplan sus condiciones.`
      }
      textoConfirmar={accion}
      destructiva={activo}
      alConfirmar={async () => {
        const resultado = await cambiarEstadoDeFlujo({ id, version, activo: !activo });
        if (!resultado.ok) return resultado.error.mensaje;
        toast.success(activo ? 'Se desactivó el flujo.' : 'Se reactivó el flujo.');
        router.refresh();
      }}
    >
      <Button type="button" variant="outline" size="sm">
        {accion}
      </Button>
    </DialogoConfirmacion>
  );
}

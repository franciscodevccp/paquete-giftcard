'use client';

import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { DialogoConfirmacion } from '@/components/comunes/dialogo-confirmacion';
import { Button } from '@/components/ui/button';
import { cambiarEstadoDeValor } from '@/server/acciones/configuracion';

/**
 * Desactivar o reactivar un valor de catálogo (L.4), con confirmación. Un valor desactivado deja de
 * ofrecerse en los registros nuevos, y los registros que ya lo usan lo conservan.
 */
export function BotonDeEstadoDeValor({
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
      titulo={`${accion} el valor`}
      descripcion={
        activo
          ? `«${nombre}» dejará de ofrecerse en los registros nuevos. Los registros que ya lo usan lo conservan, y se puede reactivar.`
          : `«${nombre}» volverá a ofrecerse en los registros nuevos.`
      }
      textoConfirmar={accion}
      destructiva={activo}
      alConfirmar={async () => {
        const resultado = await cambiarEstadoDeValor({ id, version, activo: !activo });
        if (!resultado.ok) return resultado.error.mensaje;
        toast.success(activo ? 'Se desactivó el valor.' : 'Se reactivó el valor.');
        router.refresh();
      }}
    >
      <Button type="button" variant="outline" size="sm">
        {accion}
      </Button>
    </DialogoConfirmacion>
  );
}

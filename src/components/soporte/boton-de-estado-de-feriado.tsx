'use client';

import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { DialogoConfirmacion } from '@/components/comunes/dialogo-confirmacion';
import { Button } from '@/components/ui/button';
import { cambiarEstadoDeFeriado } from '@/server/acciones/niveles-de-servicio';

/**
 * «Desactivar» o «Reactivar» un feriado, con confirmación (RN-117). Desactivado, el día vuelve a
 * contar en los plazos que se calculen después; los vencimientos ya calculados no cambian.
 */
export function BotonDeEstadoDeFeriado({
  id,
  version,
  activo,
  nombre,
}: {
  id: string;
  version: number;
  activo: boolean;
  /** «25-12-2026 · Navidad». */
  nombre: string;
}) {
  const router = useRouter();
  const accion = activo ? 'Desactivar' : 'Reactivar';

  return (
    <DialogoConfirmacion
      titulo={`${accion} el feriado`}
      descripcion={
        activo
          ? `«${nombre}» volverá a contar como día hábil en los plazos que se calculen desde ahora. Los vencimientos ya calculados no cambian, y se puede reactivar.`
          : `«${nombre}» dejará de contar en los plazos que se calculen desde ahora. Los vencimientos ya calculados no cambian.`
      }
      textoConfirmar={accion}
      destructiva={activo}
      alConfirmar={async () => {
        const resultado = await cambiarEstadoDeFeriado({ id, version, activo: !activo });
        if (!resultado.ok) return resultado.error.mensaje;
        toast.success(activo ? 'Se desactivó el feriado.' : 'Se reactivó el feriado.');
        router.refresh();
      }}
    >
      <Button type="button" variant="outline" size="sm">
        {accion}
      </Button>
    </DialogoConfirmacion>
  );
}

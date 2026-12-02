'use client';

import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { DialogoConfirmacion } from '@/components/comunes/dialogo-confirmacion';
import { Button } from '@/components/ui/button';
import {
  cambiarEstadoDeCentroDeResponsabilidad,
  cambiarEstadoDeUnidadOrganizacional,
} from '@/server/acciones/unidades';

/**
 * Desactivar o reactivar una unidad o un centro de responsabilidad, con confirmación. Desactivar no
 * borra la historia: el registro deja de aparecer para operaciones nuevas.
 */
export function BotonDeEstado({
  tipo,
  id,
  version,
  activo,
  nombre,
}: {
  tipo: 'unidad' | 'centro';
  id: string;
  version: number;
  activo: boolean;
  nombre: string;
}) {
  const router = useRouter();
  const sujeto = tipo === 'unidad' ? 'la unidad' : 'el centro de responsabilidad';
  const accion = activo ? 'Desactivar' : 'Reactivar';

  return (
    <DialogoConfirmacion
      titulo={`${accion} ${sujeto}`}
      descripcion={
        activo
          ? `«${nombre}» dejará de aparecer para operaciones nuevas. Su historia se conserva y se puede reactivar.`
          : `«${nombre}» volverá a estar disponible para operaciones nuevas.`
      }
      textoConfirmar={accion}
      destructiva={activo}
      alConfirmar={async () => {
        const entrada = { id, version, activa: !activo };
        const resultado =
          tipo === 'unidad'
            ? await cambiarEstadoDeUnidadOrganizacional(entrada)
            : await cambiarEstadoDeCentroDeResponsabilidad(entrada);
        if (!resultado.ok) return resultado.error.mensaje;
        toast.success(activo ? 'Se desactivó.' : 'Se reactivó.');
        router.refresh();
      }}
    >
      <Button type="button" variant="outline" size="sm">
        {accion}
      </Button>
    </DialogoConfirmacion>
  );
}

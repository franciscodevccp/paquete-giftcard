'use client';

import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { DialogoConfirmacion } from '@/components/comunes/dialogo-confirmacion';
import { Button } from '@/components/ui/button';
import { cambiarEstadoDeRol } from '@/server/acciones/roles';

/**
 * Desactivar o reactivar un rol creado por el administrador, con confirmación. Desactivarlo no borra
 * su historia: deja de dar permisos y no se puede asignar hasta reactivarlo.
 */
export function BotonDeEstadoDeRol({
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
      titulo={`${accion} el rol`}
      descripcion={
        activo
          ? `«${nombre}» dejará de dar permisos y no se podrá asignar. Su historia se conserva y se puede reactivar.`
          : `«${nombre}» volverá a estar disponible para asignar.`
      }
      textoConfirmar={accion}
      destructiva={activo}
      alConfirmar={async () => {
        const resultado = await cambiarEstadoDeRol({ id, version, activo: !activo });
        if (!resultado.ok) return resultado.error.mensaje;
        toast.success(activo ? 'Se desactivó el rol.' : 'Se reactivó el rol.');
        router.refresh();
      }}
    >
      <Button type="button" variant="outline" size="sm">
        {accion}
      </Button>
    </DialogoConfirmacion>
  );
}

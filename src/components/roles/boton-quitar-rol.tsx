'use client';

import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { DialogoConfirmacion } from '@/components/comunes/dialogo-confirmacion';
import { Button } from '@/components/ui/button';
import { quitarRol } from '@/server/acciones/roles';

/**
 * «Quitar rol» (B.1), con confirmación. La asignación deja de regir en ese momento y queda en la
 * historia del usuario.
 */
export function BotonQuitarRol({
  id,
  usuario,
  rol,
  unidad,
}: {
  id: string;
  usuario: string;
  rol: string;
  unidad: string;
}) {
  const router = useRouter();

  return (
    <DialogoConfirmacion
      titulo="Quitar rol"
      descripcion={`${usuario} dejará de tener el rol «${rol}» con alcance en ${unidad}. El cambio rige desde su próxima acción.`}
      textoConfirmar="Quitar rol"
      destructiva
      alConfirmar={async () => {
        const resultado = await quitarRol({ id });
        if (!resultado.ok) return resultado.error.mensaje;
        toast.success('Se quitó el rol.');
        router.refresh();
      }}
    >
      <Button type="button" variant="outline" size="sm" aria-label={`Quitar rol a ${usuario}`}>
        Quitar rol
      </Button>
    </DialogoConfirmacion>
  );
}

'use client';

import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { DialogoConfirmacion } from '@/components/comunes/dialogo-confirmacion';
import { Button } from '@/components/ui/button';
import { cerrarSesionPropia } from '@/server/acciones/usuarios';

/** Cierra una de las sesiones propias abiertas en otro equipo o navegador (B.3), con confirmación. */
export function BotonCerrarSesionPropia({ id, navegador }: { id: string; navegador: string }) {
  const router = useRouter();

  return (
    <DialogoConfirmacion
      titulo="Cerrar sesión"
      descripcion={`Se cerrará en este momento su sesión en ${navegador}. Quien la use deberá ingresar de nuevo.`}
      textoConfirmar="Cerrar sesión"
      destructiva
      alConfirmar={async () => {
        const resultado = await cerrarSesionPropia({ id });
        if (!resultado.ok) return resultado.error.mensaje;
        toast.success('Se cerró la sesión.');
        router.refresh();
      }}
    >
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={`Cerrar sesión en ${navegador}`}
      >
        Cerrar sesión
      </Button>
    </DialogoConfirmacion>
  );
}

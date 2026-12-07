'use client';

import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { DialogoConfirmacion } from '@/components/comunes/dialogo-confirmacion';
import { Button } from '@/components/ui/button';
import {
  cambiarEstadoDeCuentaContable,
  cambiarEstadoDeImputacionPresupuestaria,
  cambiarEstadoDeOrigenDeAdquisicion,
  cambiarEstadoDeProveedor,
} from '@/server/acciones/catalogos-de-adquisicion';

const CATALOGOS = {
  proveedor: { sujeto: 'el proveedor', cambiar: cambiarEstadoDeProveedor },
  origen: { sujeto: 'el origen de adquisición', cambiar: cambiarEstadoDeOrigenDeAdquisicion },
  imputacion: {
    sujeto: 'la imputación presupuestaria',
    cambiar: cambiarEstadoDeImputacionPresupuestaria,
  },
  cuenta: { sujeto: 'la cuenta contable', cambiar: cambiarEstadoDeCuentaContable },
} as const;

/**
 * Desactivar o reactivar un proveedor, un origen de adquisición, una imputación presupuestaria o una
 * cuenta contable, con confirmación. Un valor desactivado deja de ofrecerse al registrar tarjetas, y
 * las tarjetas que ya lo usan lo conservan.
 */
export function BotonDeEstadoDeCatalogo({
  catalogo,
  id,
  version,
  activo,
  nombre,
}: {
  catalogo: keyof typeof CATALOGOS;
  id: string;
  version: number;
  activo: boolean;
  nombre: string;
}) {
  const router = useRouter();
  const { sujeto, cambiar } = CATALOGOS[catalogo];
  const accion = activo ? 'Desactivar' : 'Reactivar';

  return (
    <DialogoConfirmacion
      titulo={`${accion} ${sujeto}`}
      descripcion={
        activo
          ? `«${nombre}» dejará de ofrecerse al registrar tarjetas. Las tarjetas que ya lo usan lo conservan, y se puede reactivar.`
          : `«${nombre}» volverá a ofrecerse al registrar tarjetas.`
      }
      textoConfirmar={accion}
      destructiva={activo}
      alConfirmar={async () => {
        const resultado = await cambiar({ id, version, activo: !activo });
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

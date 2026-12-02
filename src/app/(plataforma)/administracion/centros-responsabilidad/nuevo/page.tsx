import type { Metadata } from 'next';
import Link from 'next/link';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EstadoVacio } from '@/components/comunes/estado-vacio';
import { Button } from '@/components/ui/button';
import { FormularioDeCentro } from '@/components/unidades/formulario-de-centro';
import { unidadesAsignables } from '@/server/consultas/unidades';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Nuevo centro de responsabilidad' };

/** Nuevo centro de responsabilidad (D.1), ligado a una unidad activa del alcance. */
export default async function NuevoCentro() {
  const usuario = await exigirPermisoEnPagina('admin.unidades');
  const unidades = await unidadesAsignables(usuario);

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/administracion/centros-responsabilidad">
        Centros de responsabilidad
      </EnlaceDeRegreso>
      <h1 className="text-2xl font-semibold">Nuevo centro de responsabilidad</h1>
      {unidades.length === 0 ? (
        <EstadoVacio
          titulo="No hay unidades activas"
          descripcion="Un centro de responsabilidad se liga a una unidad activa. Cree o reactive una unidad primero."
        >
          <Button asChild>
            <Link href="/administracion/unidades">Ir a Unidades organizacionales</Link>
          </Button>
        </EstadoVacio>
      ) : (
        <FormularioDeCentro unidades={unidades} />
      )}
    </div>
  );
}

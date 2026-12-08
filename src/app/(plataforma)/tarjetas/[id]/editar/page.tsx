import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EstadoVacio } from '@/components/comunes/estado-vacio';
import { FormularioDeEdicion } from '@/components/tarjetas/formulario-de-tarjeta';
import { Button } from '@/components/ui/button';
import { datosParaEditarTarjeta } from '@/server/consultas/tarjetas';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Editar tarjeta' };

/**
 * «Editar» (C.5): corrige los datos del registro de una tarjeta Disponible o Bloqueada que nunca fue
 * asignada. Exige `tarjetas.editar` sobre la unidad que la custodia; fuera del alcance, la tarjeta no
 * existe. Después de la primera asignación, el monto cambia solo con «Ajustar monto» (RN-16).
 */
export default async function EditarTarjeta({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirPermisoEnPagina('tarjetas.editar');
  const { id } = await params;
  const datos = await datosParaEditarTarjeta(usuario, id);
  if (!datos) notFound();
  const ficha = `/tarjetas/${datos.tarjeta.id}`;

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href={ficha}>Volver a la ficha</EnlaceDeRegreso>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold break-all">
          Editar la tarjeta {datos.tarjeta.identificador}
        </h1>
        <p className="max-w-3xl text-muted-foreground">
          Corrija los datos del registro. La unidad que custodia la tarjeta ({datos.tarjeta.unidad})
          cambia con el traspaso de custodia. Después de la primera asignación, el monto solo cambia
          con «Ajustar monto».
        </p>
      </div>
      {datos.impedimento ? (
        <EstadoVacio titulo="Esta tarjeta ya no se edita" descripcion={datos.impedimento}>
          <Button asChild>
            <Link href={ficha}>Volver a la ficha</Link>
          </Button>
        </EstadoVacio>
      ) : (
        <FormularioDeEdicion tarjeta={datos.tarjeta} opciones={datos.opciones} />
      )}
    </div>
  );
}

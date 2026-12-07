import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { FormularioDeValorNuevo } from '@/components/configuracion/formulario-de-valor';
import { obtenerCatalogo, siguienteOrden } from '@/server/consultas/catalogos';
import { estadosDeTarjetaParaElegir } from '@/server/consultas/estados';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Nuevo valor' };

/**
 * Nuevo valor de un catálogo (L.4, J.12): código, nombre, orden y, en los subestados, el estado de la
 * tarjeta. El orden propuesto va después del último valor.
 */
export default async function NuevoValor({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirPermisoNacionalEnPagina('admin.catalogos');
  const { id } = await params;
  const catalogo = await obtenerCatalogo(usuario, id);
  if (!catalogo) notFound();
  const [orden, estados] = await Promise.all([
    siguienteOrden(usuario, catalogo.id),
    catalogo.porEstadoDeTarjeta
      ? estadosDeTarjetaParaElegir(usuario, 'admin.catalogos')
      : undefined,
  ]);
  if (orden === null) notFound();

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href={`/administracion/catalogos/${catalogo.id}`}>
        {catalogo.nombre}
      </EnlaceDeRegreso>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Nuevo valor</h1>
        <p className="text-muted-foreground">En el catálogo «{catalogo.nombre}».</p>
      </div>
      <FormularioDeValorNuevo catalogoId={catalogo.id} ordenSugerido={orden} estados={estados} />
    </div>
  );
}

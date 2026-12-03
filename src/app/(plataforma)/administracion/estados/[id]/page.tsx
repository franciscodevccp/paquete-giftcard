import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import {
  NavegacionDeSecciones,
  seccionesDeFicha,
} from '@/components/comunes/navegacion-de-secciones';
import { FormularioDeEstado } from '@/components/configuracion/formulario-de-estado';
import { formatearFechaHora } from '@/lib/formato';
import { obtenerEstado } from '@/server/consultas/estados';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Estado' };

/**
 * Ficha de un estado (L.4, C.8): la edición de su etiqueta, su color y su descripción, con la
 * etiqueta como se verá. El código y el significado del estado no cambian.
 */
export default async function FichaDeEstado({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirPermisoNacionalEnPagina('admin.catalogos');
  const { id } = await params;
  const estado = await obtenerEstado(usuario, id);
  if (!estado) notFound();
  const ruta = `/administracion/estados/${estado.id}`;

  return (
    <div className="space-y-8">
      <EnlaceDeRegreso href="/administracion/estados">Estados</EnlaceDeRegreso>
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold break-words">{estado.etiqueta}</h1>
        <EtiquetaEstado etiqueta={estado.etiqueta} tono={estado.tono} />
      </div>

      <NavegacionDeSecciones
        etiqueta="Secciones de la ficha"
        secciones={seccionesDeFicha(ruta)}
        actual={ruta}
      />

      <section aria-labelledby="datos-del-estado" className="space-y-3">
        <h2 id="datos-del-estado" className="text-lg font-semibold">
          Datos del estado
        </h2>
        <dl className="grid max-w-xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Entidad</dt>
          <dd>{estado.nombreDeEntidad}</dd>
          <dt className="text-muted-foreground">Código</dt>
          <dd>{estado.codigo}</dd>
          <dt className="text-muted-foreground">Etiqueta inicial</dt>
          <dd>{estado.etiquetaInicial}</dd>
          <dt className="text-muted-foreground">Último cambio</dt>
          <dd>
            {estado.actualizadoEn
              ? `${formatearFechaHora(estado.actualizadoEn)}, por ${estado.actualizadoPor ?? '—'}`
              : 'Conserva los valores iniciales'}
          </dd>
        </dl>
      </section>

      <section aria-labelledby="editar-estado" className="space-y-3">
        <h2 id="editar-estado" className="text-lg font-semibold">
          Editar
        </h2>
        {/* La versión en la clave rehace el formulario después de guardar, con la versión nueva. */}
        <FormularioDeEstado
          key={estado.version}
          estado={{
            id: estado.id,
            version: estado.version,
            etiqueta: estado.etiqueta,
            tono: estado.tono,
            descripcion: estado.descripcion,
          }}
        />
      </section>
    </div>
  );
}

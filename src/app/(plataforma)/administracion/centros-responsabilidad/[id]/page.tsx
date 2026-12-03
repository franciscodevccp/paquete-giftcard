import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import {
  NavegacionDeSecciones,
  seccionesDeFicha,
} from '@/components/comunes/navegacion-de-secciones';
import { BotonDeEstado } from '@/components/unidades/boton-de-estado';
import { FormularioDeEdicion } from '@/components/unidades/formulario-de-edicion';
import { obtenerCentro } from '@/server/consultas/unidades';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Centro de responsabilidad' };

/**
 * Ficha de un centro de responsabilidad (D.1): sus datos, la edición del código y el nombre, y la
 * desactivación o reactivación. Fuera del alcance responde «No encontramos lo que busca».
 */
export default async function FichaDeCentro({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirPermisoEnPagina('admin.unidades');
  const { id } = await params;
  const centro = await obtenerCentro(usuario, id);
  if (!centro) notFound();
  const ruta = `/administracion/centros-responsabilidad/${centro.id}`;

  // Un centro desactivado de una unidad desactivada no se puede reactivar hasta reactivar la unidad.
  const puedeCambiarEstado = centro.activo || centro.unidad.activa;

  return (
    <div className="space-y-8">
      <EnlaceDeRegreso href="/administracion/centros-responsabilidad">
        Centros de responsabilidad
      </EnlaceDeRegreso>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold">{centro.nombre}</h1>
          {centro.activo ? (
            <EtiquetaEstado etiqueta="Activo" tono="exito" />
          ) : (
            <EtiquetaEstado etiqueta="Desactivado" tono="neutro" />
          )}
        </div>
        {puedeCambiarEstado && (
          <BotonDeEstado
            tipo="centro"
            id={centro.id}
            version={centro.version}
            activo={centro.activo}
            nombre={centro.nombre}
          />
        )}
      </div>

      <NavegacionDeSecciones
        etiqueta="Secciones de la ficha"
        secciones={seccionesDeFicha(ruta)}
        actual={ruta}
      />

      <section aria-labelledby="datos-del-centro" className="space-y-3">
        <h2 id="datos-del-centro" className="text-lg font-semibold">
          Datos del centro de responsabilidad
        </h2>
        <dl className="grid max-w-xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Código</dt>
          <dd>{centro.codigo}</dd>
          <dt className="text-muted-foreground">Unidad</dt>
          <dd>
            <Link href={`/administracion/unidades/${centro.unidad.id}`} className="underline">
              {centro.unidad.codigo} · {centro.unidad.nombre}
            </Link>
            {!centro.unidad.activa && ' (desactivada)'}
          </dd>
        </dl>
        {!puedeCambiarEstado && (
          <p className="text-sm text-muted-foreground">
            Para reactivar este centro, reactive primero su unidad.
          </p>
        )}
      </section>

      <section aria-labelledby="editar-centro" className="space-y-3">
        <h2 id="editar-centro" className="text-lg font-semibold">
          Editar
        </h2>
        {/* La versión en la clave rehace el formulario después de guardar, con la versión nueva. */}
        <FormularioDeEdicion
          key={centro.version}
          tipo="centro"
          registro={{
            id: centro.id,
            version: centro.version,
            codigo: centro.codigo,
            nombre: centro.nombre,
          }}
        />
      </section>
    </div>
  );
}

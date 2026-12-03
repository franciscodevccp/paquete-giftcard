import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import {
  NavegacionDeSecciones,
  seccionesDeFicha,
} from '@/components/comunes/navegacion-de-secciones';
import { BotonDeEstado } from '@/components/unidades/boton-de-estado';
import { FormularioDeEdicion } from '@/components/unidades/formulario-de-edicion';
import { formatearEntero } from '@/lib/formato';
import { nombreDeRegion } from '@/lib/regiones';
import { NOMBRES_DE_TIPO } from '@/lib/unidades';
import { obtenerUnidad } from '@/server/consultas/unidades';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Unidad organizacional' };

/**
 * Ficha de una unidad organizacional (J.9): sus datos, la edición del código y el nombre, y la
 * desactivación o reactivación. Una unidad fuera del alcance responde «No encontramos lo que busca».
 */
export default async function FichaDeUnidad({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirPermisoEnPagina('admin.unidades');
  const { id } = await params;
  const unidad = await obtenerUnidad(usuario, id);
  if (!unidad) notFound();
  const ruta = `/administracion/unidades/${unidad.id}`;

  // La Dirección Nacional no se desactiva: es la raíz del árbol.
  const puedeCambiarEstado = unidad.tipo !== 'NACIONAL';

  return (
    <div className="space-y-8">
      <EnlaceDeRegreso href="/administracion/unidades">Unidades organizacionales</EnlaceDeRegreso>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold">{unidad.nombre}</h1>
          {unidad.activa ? (
            <EtiquetaEstado etiqueta="Activa" tono="exito" />
          ) : (
            <EtiquetaEstado etiqueta="Desactivada" tono="neutro" />
          )}
        </div>
        {puedeCambiarEstado && (
          <BotonDeEstado
            tipo="unidad"
            id={unidad.id}
            version={unidad.version}
            activo={unidad.activa}
            nombre={unidad.nombre}
          />
        )}
      </div>

      <NavegacionDeSecciones
        etiqueta="Secciones de la ficha"
        secciones={seccionesDeFicha(ruta)}
        actual={ruta}
      />

      <section aria-labelledby="datos-de-la-unidad" className="space-y-3">
        <h2 id="datos-de-la-unidad" className="text-lg font-semibold">
          Datos de la unidad
        </h2>
        <dl className="grid max-w-xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Código</dt>
          <dd>{unidad.codigo}</dd>
          <dt className="text-muted-foreground">Tipo</dt>
          <dd>{NOMBRES_DE_TIPO[unidad.tipo]}</dd>
          <dt className="text-muted-foreground">Unidad superior</dt>
          <dd>{unidad.superior ? `${unidad.superior.codigo} · ${unidad.superior.nombre}` : '—'}</dd>
          <dt className="text-muted-foreground">Región</dt>
          <dd>{unidad.regionCodigo ? nombreDeRegion(unidad.regionCodigo) : '—'}</dd>
          <dt className="text-muted-foreground">Centros de responsabilidad activos</dt>
          <dd>{formatearEntero(unidad.centrosActivos)}</dd>
        </dl>
      </section>

      <section aria-labelledby="editar-unidad" className="space-y-3">
        <h2 id="editar-unidad" className="text-lg font-semibold">
          Editar
        </h2>
        {/* La versión en la clave rehace el formulario después de guardar, con la versión nueva. */}
        <FormularioDeEdicion
          key={unidad.version}
          tipo="unidad"
          registro={{
            id: unidad.id,
            version: unidad.version,
            codigo: unidad.codigo,
            nombre: unidad.nombre,
          }}
        />
      </section>
    </div>
  );
}

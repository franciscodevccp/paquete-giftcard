import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { BotonDeEstadoDeCatalogo } from '@/components/catalogos/boton-de-estado';
import { FormularioDeImputacion } from '@/components/catalogos/formulario-de-imputacion';
import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import {
  NavegacionDeSecciones,
  seccionesDeFicha,
} from '@/components/comunes/navegacion-de-secciones';
import { formatearEntero, formatearFechaHora } from '@/lib/formato';
import { obtenerImputacion } from '@/server/consultas/catalogos-de-adquisicion';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Imputación presupuestaria' };

/**
 * Ficha de una imputación presupuestaria (C.6): sus datos, la edición y la desactivación o
 * reactivación. Las tarjetas que ya la usan la conservan aunque se desactive.
 */
export default async function FichaDeImputacion({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirPermisoNacionalEnPagina('admin.catalogos');
  const { id } = await params;
  const imputacion = await obtenerImputacion(usuario, id);
  if (!imputacion) notFound();
  const ruta = `/administracion/catalogos/imputaciones/${imputacion.id}`;

  return (
    <div className="space-y-8">
      <EnlaceDeRegreso href="/administracion/catalogos/imputaciones">
        Imputaciones presupuestarias
      </EnlaceDeRegreso>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold break-words">{imputacion.denominacion}</h1>
          {imputacion.activa ? (
            <EtiquetaEstado etiqueta="Activa" tono="exito" />
          ) : (
            <EtiquetaEstado etiqueta="Desactivada" tono="neutro" />
          )}
        </div>
        <BotonDeEstadoDeCatalogo
          catalogo="imputacion"
          id={imputacion.id}
          version={imputacion.version}
          activo={imputacion.activa}
          nombre={`${imputacion.codigo} · ${imputacion.denominacion}`}
        />
      </div>

      <NavegacionDeSecciones
        etiqueta="Secciones de la ficha"
        secciones={seccionesDeFicha(ruta)}
        actual={ruta}
      />

      <section aria-labelledby="datos-de-la-imputacion" className="space-y-3">
        <h2 id="datos-de-la-imputacion" className="text-lg font-semibold">
          Datos de la imputación presupuestaria
        </h2>
        <dl className="grid max-w-xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Código</dt>
          <dd>{imputacion.codigo}</dd>
          <dt className="text-muted-foreground">Subtítulo</dt>
          <dd>{imputacion.subtitulo}</dd>
          <dt className="text-muted-foreground">Ítem</dt>
          <dd>{imputacion.item}</dd>
          <dt className="text-muted-foreground">Asignación</dt>
          <dd>{imputacion.asignacion}</dd>
          <dt className="text-muted-foreground">Denominación</dt>
          <dd className="break-words">{imputacion.denominacion}</dd>
          <dt className="text-muted-foreground">Tarjetas registradas</dt>
          <dd>{formatearEntero(imputacion.tarjetas)}</dd>
          <dt className="text-muted-foreground">Creada</dt>
          <dd>
            {formatearFechaHora(imputacion.creadoEn)}
            {imputacion.creadoPor ? `, por ${imputacion.creadoPor}` : ''}
          </dd>
        </dl>
      </section>

      <section aria-labelledby="editar-imputacion" className="space-y-3">
        <h2 id="editar-imputacion" className="text-lg font-semibold">
          Editar
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Las tarjetas con esta imputación muestran los datos nuevos.
        </p>
        {/* La versión en la clave rehace el formulario después de guardar, con la versión nueva. */}
        <FormularioDeImputacion key={imputacion.version} registro={imputacion} />
      </section>
    </div>
  );
}

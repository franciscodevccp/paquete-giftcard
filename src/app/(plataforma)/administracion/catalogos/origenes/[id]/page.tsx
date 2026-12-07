import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { BotonDeEstadoDeCatalogo } from '@/components/catalogos/boton-de-estado';
import { FormularioDeOrigen } from '@/components/catalogos/formulario-de-origen';
import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import {
  NavegacionDeSecciones,
  seccionesDeFicha,
} from '@/components/comunes/navegacion-de-secciones';
import { etiquetaDeOrigen, NOMBRES_DE_TIPO_DE_ORIGEN } from '@/lib/catalogos-de-adquisicion';
import {
  formatearEntero,
  formatearFechaCalendario,
  formatearFechaHora,
  formatearMonto,
} from '@/lib/formato';
import { formatearRut } from '@/lib/rut';
import { obtenerOrigen, opcionesDeProveedores } from '@/server/consultas/catalogos-de-adquisicion';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Origen de adquisición' };

/**
 * Ficha de un origen de adquisición (C.3): sus datos, la edición y la desactivación o reactivación.
 * Las tarjetas que ya lo usan lo conservan aunque se desactive.
 */
export default async function FichaDeOrigen({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirPermisoNacionalEnPagina('admin.catalogos');
  const { id } = await params;
  const origen = await obtenerOrigen(usuario, id);
  if (!origen) notFound();
  // Su proveedor se ofrece aunque esté desactivado, para no quitárselo al guardar.
  const proveedores = await opcionesDeProveedores(usuario, 'admin.catalogos', origen.proveedor?.id);
  const ruta = `/administracion/catalogos/origenes/${origen.id}`;
  const nombre = etiquetaDeOrigen(origen);

  return (
    <div className="space-y-8">
      <EnlaceDeRegreso href="/administracion/catalogos/origenes">
        Orígenes de adquisición
      </EnlaceDeRegreso>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold break-words">{nombre}</h1>
          {origen.activo ? (
            <EtiquetaEstado etiqueta="Activo" tono="exito" />
          ) : (
            <EtiquetaEstado etiqueta="Desactivado" tono="neutro" />
          )}
        </div>
        <BotonDeEstadoDeCatalogo
          catalogo="origen"
          id={origen.id}
          version={origen.version}
          activo={origen.activo}
          nombre={nombre}
        />
      </div>

      <NavegacionDeSecciones
        etiqueta="Secciones de la ficha"
        secciones={seccionesDeFicha(ruta)}
        actual={ruta}
      />

      <section aria-labelledby="datos-del-origen" className="space-y-3">
        <h2 id="datos-del-origen" className="text-lg font-semibold">
          Datos del origen de adquisición
        </h2>
        <dl className="grid max-w-xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Tipo</dt>
          <dd>{NOMBRES_DE_TIPO_DE_ORIGEN[origen.tipo]}</dd>
          <dt className="text-muted-foreground">Número</dt>
          <dd className="break-words">{origen.numero}</dd>
          <dt className="text-muted-foreground">Proveedor</dt>
          <dd>
            {origen.proveedor ? (
              <>
                <Link
                  href={`/administracion/catalogos/proveedores/${origen.proveedor.id}`}
                  className="underline"
                >
                  {origen.proveedor.razonSocial}
                </Link>
                {` · ${formatearRut(origen.proveedor.rut)}`}
                {!origen.proveedor.activo && ' (desactivado)'}
              </>
            ) : (
              '—'
            )}
          </dd>
          <dt className="text-muted-foreground">Fecha</dt>
          <dd>{origen.fecha ? formatearFechaCalendario(origen.fecha) : '—'}</dd>
          <dt className="text-muted-foreground">Monto total</dt>
          <dd>{origen.montoTotal === null ? '—' : formatearMonto(origen.montoTotal)}</dd>
          <dt className="text-muted-foreground">Descripción</dt>
          <dd className="break-words whitespace-pre-line">{origen.descripcion || '—'}</dd>
          <dt className="text-muted-foreground">Tarjetas registradas</dt>
          <dd>{formatearEntero(origen.tarjetas)}</dd>
          <dt className="text-muted-foreground">Creado</dt>
          <dd>
            {formatearFechaHora(origen.creadoEn)}
            {origen.creadoPor ? `, por ${origen.creadoPor}` : ''}
          </dd>
        </dl>
      </section>

      <section aria-labelledby="editar-origen" className="space-y-3">
        <h2 id="editar-origen" className="text-lg font-semibold">
          Editar
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Las tarjetas de este origen muestran los datos nuevos.
        </p>
        {/* La versión en la clave rehace el formulario después de guardar, con la versión nueva. */}
        <FormularioDeOrigen key={origen.version} registro={origen} proveedores={proveedores} />
      </section>
    </div>
  );
}

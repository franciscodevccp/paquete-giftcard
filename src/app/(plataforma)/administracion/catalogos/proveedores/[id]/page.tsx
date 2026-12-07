import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { BotonDeEstadoDeCatalogo } from '@/components/catalogos/boton-de-estado';
import { FormularioDeProveedor } from '@/components/catalogos/formulario-de-proveedor';
import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import {
  NavegacionDeSecciones,
  seccionesDeFicha,
} from '@/components/comunes/navegacion-de-secciones';
import { formatearEntero, formatearFechaHora } from '@/lib/formato';
import { formatearRut } from '@/lib/rut';
import { obtenerProveedor } from '@/server/consultas/catalogos-de-adquisicion';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Proveedor' };

/**
 * Ficha de un proveedor (C.4): sus datos, la edición y la desactivación o reactivación. Las tarjetas
 * que ya lo usan lo conservan aunque se desactive.
 */
export default async function FichaDeProveedor({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirPermisoNacionalEnPagina('admin.catalogos');
  const { id } = await params;
  const proveedor = await obtenerProveedor(usuario, id);
  if (!proveedor) notFound();
  const ruta = `/administracion/catalogos/proveedores/${proveedor.id}`;

  return (
    <div className="space-y-8">
      <EnlaceDeRegreso href="/administracion/catalogos/proveedores">Proveedores</EnlaceDeRegreso>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold break-words">{proveedor.razonSocial}</h1>
          {proveedor.activo ? (
            <EtiquetaEstado etiqueta="Activo" tono="exito" />
          ) : (
            <EtiquetaEstado etiqueta="Desactivado" tono="neutro" />
          )}
        </div>
        <BotonDeEstadoDeCatalogo
          catalogo="proveedor"
          id={proveedor.id}
          version={proveedor.version}
          activo={proveedor.activo}
          nombre={proveedor.razonSocial}
        />
      </div>

      <NavegacionDeSecciones
        etiqueta="Secciones de la ficha"
        secciones={seccionesDeFicha(ruta)}
        actual={ruta}
      />

      <section aria-labelledby="datos-del-proveedor" className="space-y-3">
        <h2 id="datos-del-proveedor" className="text-lg font-semibold">
          Datos del proveedor
        </h2>
        <dl className="grid max-w-xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">RUT</dt>
          <dd>{formatearRut(proveedor.rut)}</dd>
          <dt className="text-muted-foreground">Razón social</dt>
          <dd className="break-words">{proveedor.razonSocial}</dd>
          <dt className="text-muted-foreground">Nombre de fantasía</dt>
          <dd className="break-words">{proveedor.nombreFantasia || '—'}</dd>
          <dt className="text-muted-foreground">Tarjetas registradas</dt>
          <dd>{formatearEntero(proveedor.tarjetas)}</dd>
          <dt className="text-muted-foreground">Creado</dt>
          <dd>
            {formatearFechaHora(proveedor.creadoEn)}
            {proveedor.creadoPor ? `, por ${proveedor.creadoPor}` : ''}
          </dd>
        </dl>
      </section>

      <section aria-labelledby="editar-proveedor" className="space-y-3">
        <h2 id="editar-proveedor" className="text-lg font-semibold">
          Editar
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Las tarjetas de este proveedor muestran los datos nuevos.
        </p>
        {/* La versión en la clave rehace el formulario después de guardar, con la versión nueva. */}
        <FormularioDeProveedor
          key={proveedor.version}
          registro={{
            id: proveedor.id,
            version: proveedor.version,
            rut: proveedor.rut,
            razonSocial: proveedor.razonSocial,
            nombreFantasia: proveedor.nombreFantasia,
          }}
        />
      </section>
    </div>
  );
}

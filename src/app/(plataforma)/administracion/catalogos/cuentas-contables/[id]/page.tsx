import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { BotonDeEstadoDeCatalogo } from '@/components/catalogos/boton-de-estado';
import { FormularioDeCuenta } from '@/components/catalogos/formulario-de-cuenta';
import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import {
  NavegacionDeSecciones,
  seccionesDeFicha,
} from '@/components/comunes/navegacion-de-secciones';
import { formatearEntero, formatearFechaHora } from '@/lib/formato';
import { obtenerCuenta } from '@/server/consultas/catalogos-de-adquisicion';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Cuenta contable' };

/**
 * Ficha de una cuenta contable (C.6): sus datos, la edición y la desactivación o reactivación. Las
 * tarjetas que ya la usan la conservan aunque se desactive.
 */
export default async function FichaDeCuenta({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirPermisoNacionalEnPagina('admin.catalogos');
  const { id } = await params;
  const cuenta = await obtenerCuenta(usuario, id);
  if (!cuenta) notFound();
  const ruta = `/administracion/catalogos/cuentas-contables/${cuenta.id}`;

  return (
    <div className="space-y-8">
      <EnlaceDeRegreso href="/administracion/catalogos/cuentas-contables">
        Cuentas contables
      </EnlaceDeRegreso>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold break-words">{cuenta.nombre}</h1>
          {cuenta.activa ? (
            <EtiquetaEstado etiqueta="Activa" tono="exito" />
          ) : (
            <EtiquetaEstado etiqueta="Desactivada" tono="neutro" />
          )}
        </div>
        <BotonDeEstadoDeCatalogo
          catalogo="cuenta"
          id={cuenta.id}
          version={cuenta.version}
          activo={cuenta.activa}
          nombre={`${cuenta.codigo} · ${cuenta.nombre}`}
        />
      </div>

      <NavegacionDeSecciones
        etiqueta="Secciones de la ficha"
        secciones={seccionesDeFicha(ruta)}
        actual={ruta}
      />

      <section aria-labelledby="datos-de-la-cuenta" className="space-y-3">
        <h2 id="datos-de-la-cuenta" className="text-lg font-semibold">
          Datos de la cuenta contable
        </h2>
        <dl className="grid max-w-xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Código</dt>
          <dd>{cuenta.codigo}</dd>
          <dt className="text-muted-foreground">Nombre</dt>
          <dd className="break-words">{cuenta.nombre}</dd>
          <dt className="text-muted-foreground">Tarjetas registradas</dt>
          <dd>{formatearEntero(cuenta.tarjetas)}</dd>
          <dt className="text-muted-foreground">Creada</dt>
          <dd>
            {formatearFechaHora(cuenta.creadoEn)}
            {cuenta.creadoPor ? `, por ${cuenta.creadoPor}` : ''}
          </dd>
        </dl>
      </section>

      <section aria-labelledby="editar-cuenta" className="space-y-3">
        <h2 id="editar-cuenta" className="text-lg font-semibold">
          Editar
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Las tarjetas con esta cuenta muestran los datos nuevos.
        </p>
        {/* La versión en la clave rehace el formulario después de guardar, con la versión nueva. */}
        <FormularioDeCuenta key={cuenta.version} registro={cuenta} />
      </section>
    </div>
  );
}

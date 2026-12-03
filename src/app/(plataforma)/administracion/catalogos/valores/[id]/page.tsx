import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import {
  NavegacionDeSecciones,
  seccionesDeFicha,
} from '@/components/comunes/navegacion-de-secciones';
import { BotonDeEstadoDeValor } from '@/components/configuracion/boton-de-estado-de-valor';
import { FormularioDeEdicionDeValor } from '@/components/configuracion/formulario-de-valor';
import { formatearEntero, formatearFechaHora } from '@/lib/formato';
import { obtenerValorDeCatalogo } from '@/server/consultas/catalogos';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Valor de catálogo' };

/**
 * Ficha de un valor de catálogo (L.4): sus datos, la edición del nombre y el orden, y la
 * desactivación o reactivación. Un valor que usa la plataforma no se desactiva.
 */
export default async function FichaDeValor({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirPermisoNacionalEnPagina('admin.catalogos');
  const { id } = await params;
  const valor = await obtenerValorDeCatalogo(usuario, id);
  if (!valor) notFound();
  const ruta = `/administracion/catalogos/valores/${valor.id}`;
  const rutaDelCatalogo = `/administracion/catalogos/${valor.catalogo.id}`;

  return (
    <div className="space-y-8">
      <EnlaceDeRegreso href={rutaDelCatalogo}>{valor.catalogo.nombre}</EnlaceDeRegreso>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold break-words">{valor.nombre}</h1>
          <div className="flex flex-wrap items-center gap-2">
            {valor.activo ? (
              <EtiquetaEstado etiqueta="Activo" tono="exito" />
            ) : (
              <EtiquetaEstado etiqueta="Desactivado" tono="neutro" />
            )}
            {valor.esSistema && (
              <span className="text-sm text-muted-foreground">Lo usa la plataforma</span>
            )}
          </div>
        </div>
        {!valor.esSistema && (
          <BotonDeEstadoDeValor
            id={valor.id}
            version={valor.version}
            activo={valor.activo}
            nombre={valor.nombre}
          />
        )}
      </div>

      <NavegacionDeSecciones
        etiqueta="Secciones de la ficha"
        secciones={seccionesDeFicha(ruta)}
        actual={ruta}
      />

      <section aria-labelledby="datos-del-valor" className="space-y-3">
        <h2 id="datos-del-valor" className="text-lg font-semibold">
          Datos del valor
        </h2>
        <dl className="grid max-w-xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Catálogo</dt>
          <dd>
            <Link href={rutaDelCatalogo} className="underline">
              {valor.catalogo.nombre}
            </Link>
          </dd>
          <dt className="text-muted-foreground">Código</dt>
          <dd>{valor.codigo}</dd>
          {valor.estado && (
            <>
              <dt className="text-muted-foreground">Estado de la tarjeta</dt>
              <dd>{valor.estado}</dd>
            </>
          )}
          <dt className="text-muted-foreground">Orden</dt>
          <dd>{formatearEntero(valor.orden)}</dd>
          <dt className="text-muted-foreground">Creado</dt>
          <dd>
            {formatearFechaHora(valor.creadoEn)}
            {valor.creadoPor ? `, por ${valor.creadoPor}` : ', con los valores iniciales'}
          </dd>
        </dl>
        {valor.esSistema && (
          <p className="max-w-2xl text-sm text-muted-foreground">
            La plataforma usa este valor: se puede renombrar, pero no desactivar.
          </p>
        )}
      </section>

      <section aria-labelledby="editar-valor" className="space-y-3">
        <h2 id="editar-valor" className="text-lg font-semibold">
          Editar
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          {valor.estado
            ? 'El código y el estado de la tarjeta no cambian.'
            : 'El código no cambia.'}{' '}
          Los registros que ya usan este valor muestran el nombre nuevo.
        </p>
        {/* La versión en la clave rehace el formulario después de guardar, con la versión nueva. */}
        <FormularioDeEdicionDeValor
          key={valor.version}
          valor={{ id: valor.id, version: valor.version, nombre: valor.nombre, orden: valor.orden }}
        />
      </section>
    </div>
  );
}

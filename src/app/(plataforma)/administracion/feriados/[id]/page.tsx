import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import {
  NavegacionDeSecciones,
  seccionesDeFicha,
} from '@/components/comunes/navegacion-de-secciones';
import { BotonDeEstadoDeFeriado } from '@/components/soporte/boton-de-estado-de-feriado';
import { FormularioDeNombreDeFeriado } from '@/components/soporte/formulario-de-feriado';
import { formatearFechaCalendario, formatearFechaHora } from '@/lib/formato';
import { obtenerFeriado } from '@/server/consultas/niveles-de-servicio';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Feriado' };

/**
 * Ficha de un feriado (K.8; RN-117): su fecha, que no cambia, su nombre, y la desactivación o
 * reactivación. Desactivado, el día vuelve a contar en los plazos que se calculen después.
 */
export default async function FichaDeFeriado({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirPermisoNacionalEnPagina('admin.parametros');
  const { id } = await params;
  const feriado = await obtenerFeriado(usuario, id);
  if (!feriado) notFound();
  const ruta = `/administracion/feriados/${feriado.id}`;
  const dia = formatearFechaCalendario(feriado.fecha);

  return (
    <div className="space-y-8">
      <EnlaceDeRegreso href="/administracion/feriados">Feriados</EnlaceDeRegreso>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold break-words">
            {dia} · {feriado.nombre}
          </h1>
          {feriado.activo ? (
            <EtiquetaEstado etiqueta="Activo" tono="exito" />
          ) : (
            <EtiquetaEstado etiqueta="Desactivado" tono="neutro" />
          )}
        </div>
        <BotonDeEstadoDeFeriado
          id={feriado.id}
          version={feriado.version}
          activo={feriado.activo}
          nombre={`${dia} · ${feriado.nombre}`}
        />
      </div>

      <NavegacionDeSecciones
        etiqueta="Secciones de la ficha"
        secciones={seccionesDeFicha(ruta)}
        actual={ruta}
      />

      <section aria-labelledby="datos-del-feriado" className="space-y-3">
        <h2 id="datos-del-feriado" className="text-lg font-semibold">
          Datos del feriado
        </h2>
        <dl className="grid max-w-xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Fecha</dt>
          <dd>{dia}</dd>
          <dt className="text-muted-foreground">Nombre</dt>
          <dd className="break-words">{feriado.nombre}</dd>
          <dt className="text-muted-foreground">En los plazos</dt>
          <dd>{feriado.activo ? 'No cuenta como día hábil' : 'Cuenta como día hábil'}</dd>
          <dt className="text-muted-foreground">Agregado</dt>
          <dd>{formatearFechaHora(feriado.creadoEn)}</dd>
        </dl>
      </section>

      <section aria-labelledby="editar-feriado" className="space-y-3">
        <h2 id="editar-feriado" className="text-lg font-semibold">
          Editar
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          La fecha no cambia: si quedó mal, desactive este feriado y agregue el día correcto.
        </p>
        {/* La versión en la clave rehace el formulario después de guardar, con la versión nueva. */}
        <FormularioDeNombreDeFeriado
          key={feriado.version}
          feriado={{ id: feriado.id, version: feriado.version, nombre: feriado.nombre }}
        />
      </section>
    </div>
  );
}

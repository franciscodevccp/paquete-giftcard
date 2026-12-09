import { CircleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import {
  NavegacionDeSecciones,
  seccionesDeFicha,
} from '@/components/comunes/navegacion-de-secciones';
import { TablaCompleta, type ColumnaDeTablaCompleta } from '@/components/comunes/tabla-completa';
import { BotonDeEstadoDeFlujo } from '@/components/flujos/boton-de-estado-de-flujo';
import { FormularioDeFlujo } from '@/components/flujos/formulario-de-flujo';
import { NOMBRES_DE_ALCANCE, plazoEnPalabras } from '@/lib/flujos';
import { formatearFecha } from '@/lib/formato';
import { obtenerFlujo, rolesParaLosNiveles, type NivelDelFlujo } from '@/server/consultas/flujos';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Flujo de aprobación' };

const COLUMNAS_DE_LOS_NIVELES: readonly ColumnaDeTablaCompleta<NivelDelFlujo>[] = [
  { clave: 'orden', titulo: 'Nivel', alineacion: 'derecha', celda: (nivel) => nivel.orden },
  {
    clave: 'nombre',
    titulo: 'Nombre',
    celda: (nivel) => (
      <span className="block max-w-48 whitespace-normal [overflow-wrap:anywhere]">
        {nivel.nombre}
      </span>
    ),
  },
  {
    clave: 'rol',
    titulo: 'Rol que lo resuelve',
    celda: (nivel) => (nivel.rolActivo ? nivel.rol : `${nivel.rol} (desactivado)`),
  },
  { clave: 'alcance', titulo: 'Alcance', celda: (nivel) => NOMBRES_DE_ALCANCE[nivel.alcance] },
  { clave: 'plazo', titulo: 'Plazo', celda: (nivel) => plazoEnPalabras(nivel.plazoDiasHabiles) },
  { clave: 'firma', titulo: 'Firma', celda: (nivel) => (nivel.requiereFirma ? 'Sí' : 'No') },
];

/**
 * Ficha de un flujo de aprobación (G.1, L.3, J.12): sus condiciones y sus niveles (rol, alcance,
 * plazo y firma), con los avisos que impiden que funcione, la edición, y desactivar y reactivar.
 */
export default async function FichaDeFlujo({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirPermisoNacionalEnPagina('admin.flujos');
  const { id } = await params;
  const flujo = await obtenerFlujo(usuario, id);
  if (!flujo) notFound();
  const roles = await rolesParaLosNiveles(
    usuario,
    flujo.niveles.map((nivel) => nivel.rolId),
  );
  const ruta = `/administracion/flujos/${flujo.id}`;

  return (
    <div className="space-y-8">
      <EnlaceDeRegreso href="/administracion/flujos">Flujos de aprobación</EnlaceDeRegreso>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold [overflow-wrap:anywhere]">{flujo.nombre}</h1>
          <div className="flex flex-wrap items-center gap-2">
            {flujo.activo ? (
              <EtiquetaEstado etiqueta="Activo" tono="exito" />
            ) : (
              <EtiquetaEstado etiqueta="Desactivado" tono="neutro" />
            )}
            <span className="text-sm text-muted-foreground">Prioridad {flujo.prioridad}</span>
          </div>
          <p className="text-sm text-muted-foreground">
            {flujo.creadoPor
              ? `Creado por ${flujo.creadoPor} el ${formatearFecha(flujo.creadoEn)}.`
              : `Creado con los valores iniciales de la plataforma el ${formatearFecha(flujo.creadoEn)}.`}
          </p>
        </div>
        <BotonDeEstadoDeFlujo
          id={flujo.id}
          version={flujo.version}
          activo={flujo.activo}
          nombre={flujo.nombre}
        />
      </div>

      <NavegacionDeSecciones
        etiqueta="Secciones de la ficha"
        secciones={seccionesDeFicha(ruta)}
        actual={ruta}
      />

      {flujo.avisos.length > 0 && (
        <div
          role="alert"
          className="flex max-w-3xl gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <ul className="space-y-1">
            {flujo.avisos.map((aviso) => (
              <li key={aviso}>{aviso}</li>
            ))}
          </ul>
        </div>
      )}

      <section aria-labelledby="condiciones" className="space-y-3">
        <h2 id="condiciones" className="text-lg font-semibold">
          Condiciones
        </h2>
        <ul className="list-disc space-y-0.5 pl-5">
          {flujo.descripcionDeCondiciones.map((condicion) => (
            <li key={condicion}>{condicion}</li>
          ))}
        </ul>
        {flujo.esGeneral && (
          <p className="max-w-3xl text-sm text-muted-foreground">
            Vale para toda rendición que no cumpla las condiciones de un flujo activo de mayor
            prioridad.
          </p>
        )}
      </section>

      <section aria-labelledby="niveles" className="space-y-3">
        <h2 id="niveles" className="text-lg font-semibold">
          Niveles
        </h2>
        <TablaCompleta
          titulo={`Niveles de ${flujo.nombre}`}
          columnas={COLUMNAS_DE_LOS_NIVELES}
          filas={flujo.niveles}
          claveDeFila={(nivel) => String(nivel.orden)}
        />
      </section>

      <section aria-labelledby="editar-flujo" className="space-y-3">
        <div className="space-y-1">
          <h2 id="editar-flujo" className="text-lg font-semibold">
            Editar
          </h2>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Los cambios rigen para las rendiciones que se envíen después de guardar. Las ya enviadas
            conservan los niveles que tenían.
          </p>
        </div>
        {/* La versión en la clave rehace el formulario después de guardar, con la versión nueva. */}
        <FormularioDeFlujo
          key={flujo.version}
          roles={roles}
          flujo={{
            id: flujo.id,
            version: flujo.version,
            nombre: flujo.nombre,
            prioridad: flujo.prioridad,
            ...flujo.condiciones,
            niveles: flujo.niveles,
          }}
        />
      </section>
    </div>
  );
}

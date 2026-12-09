import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import {
  NavegacionDeSecciones,
  seccionesDeFicha,
} from '@/components/comunes/navegacion-de-secciones';
import { AccionesDelAviso } from '@/components/soporte/acciones-del-aviso';
import { formatearFechaHora } from '@/lib/formato';
import { ESTADOS_DE_AVISO, formatearMinutos } from '@/lib/mantenciones';
import { obtenerAviso } from '@/server/consultas/mantenciones';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Aviso de mantención' };

/**
 * Ficha de un aviso de mantención (K.16, K.17; RN-122): su ventana, su mensaje, sus constancias y
 * su autorización, con las acciones que admite su estado.
 */
export default async function FichaDeAviso({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirPermisoNacionalEnPagina('soporte.publicar_avisos');
  const { id } = await params;
  const aviso = await obtenerAviso(usuario, id);
  if (!aviso) notFound();
  const ruta = `/administracion/avisos/${aviso.id}`;
  const duracion = Math.round((aviso.fin.getTime() - aviso.inicio.getTime()) / 60_000);

  return (
    <div className="space-y-8">
      <EnlaceDeRegreso href="/administracion/avisos">Avisos de mantención</EnlaceDeRegreso>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <h1 className="text-2xl font-semibold [overflow-wrap:anywhere]">{aviso.titulo}</h1>
          <div className="flex flex-wrap gap-1">
            <EtiquetaEstado {...ESTADOS_DE_AVISO[aviso.estado]} />
            {aviso.fueraDePlazo && <EtiquetaEstado etiqueta="Fuera de plazo" tono="advertencia" />}
            {aviso.enHorarioLaboral && (
              <EtiquetaEstado etiqueta="En horario laboral" tono="advertencia" />
            )}
          </div>
        </div>
        <AccionesDelAviso
          aviso={{
            id: aviso.id,
            version: aviso.version,
            titulo: aviso.titulo,
            estado: aviso.estado,
            autorizada: aviso.autorizadaPor !== null,
          }}
        />
      </div>

      <NavegacionDeSecciones
        etiqueta="Secciones de la ficha"
        secciones={seccionesDeFicha(ruta)}
        actual={ruta}
      />

      <section aria-labelledby="datos-del-aviso" className="space-y-3">
        <h2 id="datos-del-aviso" className="text-lg font-semibold">
          Datos del aviso
        </h2>
        <dl className="grid max-w-3xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Inicio</dt>
          <dd>{formatearFechaHora(aviso.inicio)}</dd>
          <dt className="text-muted-foreground">Fin</dt>
          <dd>
            {formatearFechaHora(aviso.fin)} ({formatearMinutos(duracion)})
          </dd>
          {aviso.finalizadaEn && (
            <>
              <dt className="text-muted-foreground">Finalizada</dt>
              <dd>{formatearFechaHora(aviso.finalizadaEn)}</dd>
            </>
          )}
          <dt className="text-muted-foreground">Mensaje</dt>
          <dd className="whitespace-pre-line [overflow-wrap:anywhere]">{aviso.mensaje}</dd>
          <dt className="text-muted-foreground">Publicado</dt>
          <dd className="[overflow-wrap:anywhere]">
            {formatearFechaHora(aviso.publicadoEn)}, por {aviso.publicadoPor}
          </dd>
          <dt className="text-muted-foreground">Anticipación</dt>
          <dd>
            {aviso.fueraDePlazo
              ? 'Fuera de plazo: menos de 48 horas antes del inicio'
              : 'Con al menos 48 horas antes del inicio'}
          </dd>
          <dt className="text-muted-foreground">Horario</dt>
          <dd>
            {aviso.enHorarioLaboral
              ? 'Toca el horario laboral de soporte'
              : 'Fuera del horario laboral de soporte'}
          </dd>
          {aviso.justificacion && (
            <>
              <dt className="text-muted-foreground">Justificación</dt>
              <dd className="whitespace-pre-line [overflow-wrap:anywhere]">
                {aviso.justificacion}
              </dd>
            </>
          )}
          <dt className="text-muted-foreground">Autorización</dt>
          <dd className="[overflow-wrap:anywhere]">
            {aviso.autorizadaPor && aviso.autorizacionRegistradaEn
              ? `${aviso.autorizadaPor} (registrada el ${formatearFechaHora(aviso.autorizacionRegistradaEn)})`
              : 'Sin autorización registrada: su tiempo cuenta como no disponible.'}
          </dd>
          {aviso.canceladoEn && (
            <>
              <dt className="text-muted-foreground">Cancelado</dt>
              <dd className="[overflow-wrap:anywhere]">
                {formatearFechaHora(aviso.canceladoEn)}: {aviso.motivoCancelacion}
              </dd>
            </>
          )}
        </dl>
      </section>
    </div>
  );
}

import type { Metadata } from 'next';
import Link from 'next/link';

import {
  BotonMarcarLeida,
  BotonMarcarTodas,
  EnlaceDeNotificacion,
} from '@/components/alertas/acciones-de-notificaciones';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { LECTURAS_DE_NOTIFICACION } from '@/lib/alertas';
import { formatearEntero, formatearFechaHora } from '@/lib/formato';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  LISTADO_DE_NOTIFICACIONES,
  listarNotificaciones,
  type FilaDeNotificacion,
} from '@/server/consultas/alertas';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Mis notificaciones' };

const RUTA = '/notificaciones';

const COLUMNAS: ColumnaDeTabla<FilaDeNotificacion, 'creada'>[] = [
  {
    clave: 'notificacion',
    titulo: 'Notificación',
    celda: (fila) => (
      <span className="block max-w-96 min-w-48 whitespace-normal [overflow-wrap:anywhere]">
        <EnlaceDeNotificacion id={fila.id} url={fila.url} leida={fila.leidaEn !== null}>
          {fila.titulo}
        </EnlaceDeNotificacion>
        <span className="block text-xs text-muted-foreground">{fila.cuerpo}</span>
      </span>
    ),
  },
  {
    clave: 'lectura',
    titulo: 'Estado',
    celda: (fila) =>
      fila.leidaEn ? (
        <EtiquetaEstado etiqueta="Leída" tono="neutro" />
      ) : (
        <EtiquetaEstado etiqueta="No leída" tono="informacion" />
      ),
  },
  {
    clave: 'creada',
    titulo: 'Fecha',
    orden: 'creada',
    celda: (fila) => formatearFechaHora(fila.creadaEn),
  },
  {
    clave: 'acciones',
    titulo: 'Acciones',
    celda: (fila) => (fila.leidaEn ? null : <BotonMarcarLeida id={fila.id} />),
  },
];

/**
 * Mis notificaciones (I.1; docs/06-modulos-y-pantallas.md, módulo 8): los avisos de las alertas que
 * recibió el usuario, con las leídas y las no leídas. Cada persona ve solo las suyas.
 */
export default async function MisNotificaciones({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('alertas.ver');
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_NOTIFICACIONES);
  const { filas, total, noLeidas } = await listarNotificaciones(usuario, parametros);
  const filtrado = Boolean(parametros.busqueda) || Object.keys(parametros.filtros).length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Mis notificaciones</h1>
          <p className="max-w-2xl text-muted-foreground">
            Los avisos de las alertas que le corresponden. Abra uno para ir al registro que lo
            originó.{' '}
            {noLeidas === 0
              ? 'No tiene notificaciones sin leer.'
              : noLeidas === 1
                ? 'Tiene 1 notificación sin leer.'
                : `Tiene ${formatearEntero(noLeidas)} notificaciones sin leer.`}
          </p>
          <Link
            href="/mi-cuenta/notificaciones"
            className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline md:min-h-9"
          >
            Elegir cómo recibo las alertas
          </Link>
        </div>
        {noLeidas > 0 && <BotonMarcarTodas />}
      </div>

      <FiltrosDeListado
        etiquetaDeBusqueda="Buscar por título"
        filtros={[
          {
            clave: 'lectura',
            etiqueta: 'Estado',
            opciones: Object.entries(LECTURAS_DE_NOTIFICACION).map(([valor, etiqueta]) => ({
              valor,
              etiqueta,
            })),
          },
        ]}
      />

      <TablaPaginada
        titulo="Mis notificaciones"
        ruta={RUTA}
        columnas={COLUMNAS}
        filas={filas}
        claveDeFila={(fila) => fila.id}
        total={total}
        parametros={parametros}
        busqueda={busqueda}
        vacio={
          filtrado
            ? {
                titulo: 'No hay notificaciones con estos filtros',
                descripcion: 'Revise la búsqueda o quite algún filtro.',
              }
            : {
                titulo: 'No tiene notificaciones',
                descripcion:
                  'Aquí llegan los avisos de las alertas que le corresponden, y también se muestran en la campana de la barra superior.',
              }
        }
      />
    </div>
  );
}

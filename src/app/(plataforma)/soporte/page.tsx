import type { Metadata } from 'next';
import Link from 'next/link';

import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { CeldaDePlazo } from '@/components/soporte/celda-de-plazo';
import { NavegacionDeSoporte } from '@/components/soporte/navegacion-de-soporte';
import { Button } from '@/components/ui/button';
import { formatearFechaHora } from '@/lib/formato';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  datosDeLaMesaDeAyuda,
  esDeSoporte,
  LISTADO_DE_MIS_TICKETS,
  listarMisTickets,
  opcionesDeLosListadosDeTickets,
  type FilaDeTicket,
  type OrdenDeTickets,
} from '@/server/consultas/tickets';
import { entorno } from '@/server/entorno';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Mis tickets' };

const RUTA = '/soporte';

const COLUMNAS: ColumnaDeTabla<FilaDeTicket, OrdenDeTickets>[] = [
  {
    clave: 'folio',
    titulo: 'Folio',
    celda: (fila) => (
      <Link href={`${RUTA}/${fila.id}`} className="whitespace-nowrap hover:underline">
        {fila.folio}
      </Link>
    ),
  },
  {
    clave: 'titulo',
    titulo: 'Título',
    celda: (fila) => (
      <span className="block max-w-72 min-w-40 whitespace-normal [overflow-wrap:anywhere]">
        {fila.titulo}
      </span>
    ),
  },
  {
    clave: 'nivel',
    titulo: 'Nivel',
    orden: 'nivel',
    celda: (fila) => <EtiquetaEstado etiqueta={fila.nivel.nombre} tono={fila.nivel.tono} />,
  },
  {
    clave: 'estado',
    titulo: 'Estado',
    orden: 'estado',
    celda: (fila) => <EtiquetaEstado etiqueta={fila.estado.etiqueta} tono={fila.estado.tono} />,
  },
  {
    clave: 'plazo',
    titulo: 'Plazo',
    celda: (fila) => <CeldaDePlazo plazo={fila.plazo} />,
  },
  {
    clave: 'responsable',
    titulo: 'Responsable',
    celda: (fila) =>
      fila.responsable ? (
        <span className="block max-w-48 min-w-32 whitespace-normal">{fila.responsable}</span>
      ) : (
        <span className="text-muted-foreground">Sin asignar</span>
      ),
  },
  {
    clave: 'creado',
    titulo: 'Registrado el',
    orden: 'creado',
    celda: (fila) => formatearFechaHora(fila.creadoEn),
  },
];

/**
 * Mis tickets (K.2, K.3, K.5, K.8): los tickets que registró el usuario, con su nivel, su estado y su
 * responsable, búsqueda por folio o título, filtros en la URL, orden y paginación en el servidor. A
 * la vista, la casilla de correo de la mesa de ayuda y su horario de atención. Lo ve todo usuario
 * con `soporte.crear_ticket`; soporte ve además «Gestión de tickets».
 */
export default async function MisTickets({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('soporte.crear_ticket');
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_MIS_TICKETS);
  const [{ filas, total }, opciones, horario] = await Promise.all([
    listarMisTickets(usuario, parametros),
    opcionesDeLosListadosDeTickets(usuario),
    datosDeLaMesaDeAyuda(),
  ]);
  const { CORREO_SOPORTE } = entorno();
  const filtrado = Boolean(parametros.busqueda) || Object.keys(parametros.filtros).length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Soporte</h1>
          <p className="max-w-2xl text-muted-foreground">
            Registre una incidencia y siga su estado, su responsable y su historial de atención. Le
            avisamos por correo cada cambio de sus tickets.
          </p>
        </div>
        <Button asChild>
          <Link href={`${RUTA}/nuevo`}>Registrar incidencia</Link>
        </Button>
      </div>

      <section
        aria-labelledby="mesa-de-ayuda"
        className="grid max-w-3xl gap-3 rounded-lg border p-4 text-sm sm:grid-cols-2"
      >
        <h2 id="mesa-de-ayuda" className="font-semibold sm:col-span-2">
          Mesa de ayuda
        </h2>
        <div className="space-y-1">
          <p className="text-muted-foreground">Correo de soporte</p>
          <a
            href={`mailto:${CORREO_SOPORTE}`}
            className="font-medium [overflow-wrap:anywhere] hover:underline"
          >
            {CORREO_SOPORTE}
          </a>
        </div>
        <div className="space-y-1">
          <p className="text-muted-foreground">Horario de atención</p>
          <p className="font-medium">
            Lunes a viernes, de {horario.inicio} a {horario.fin} (hora de Chile), excepto feriados
          </p>
        </div>
      </section>

      <NavegacionDeSoporte actual={RUTA} deSoporte={esDeSoporte(usuario)} />

      <FiltrosDeListado
        etiquetaDeBusqueda="Buscar por folio o título"
        filtros={[
          { clave: 'estado', etiqueta: 'Estado', opciones: opciones.estados },
          { clave: 'nivel', etiqueta: 'Nivel', opciones: opciones.niveles },
        ]}
      />

      <TablaPaginada
        titulo="Mis tickets"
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
                titulo: 'No hay tickets con estos filtros',
                descripcion: 'Revise la búsqueda o quite algún filtro.',
              }
            : {
                titulo: 'Todavía no registra tickets',
                descripcion:
                  'Si tiene un problema con la plataforma, regístrelo con «Registrar incidencia».',
              }
        }
      />
    </div>
  );
}

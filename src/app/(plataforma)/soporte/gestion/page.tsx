import type { Metadata } from 'next';
import Link from 'next/link';

import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { CeldaDePlazo } from '@/components/soporte/celda-de-plazo';
import { NavegacionDeSoporte } from '@/components/soporte/navegacion-de-soporte';
import { formatearFechaHora } from '@/lib/formato';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  LISTADO_DE_GESTION_DE_TICKETS,
  listarTicketsDeSoporte,
  opcionesDeLosListadosDeTickets,
  type FilaDeTicket,
  type OrdenDeTickets,
} from '@/server/consultas/tickets';
import { exigirAlgunPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Gestión de tickets' };

const RUTA = '/soporte/gestion';

const OPCIONES_DE_RESPONSABLE = [
  { valor: 'mios', etiqueta: 'A mi cargo' },
  { valor: 'sin', etiqueta: 'Sin asignar' },
] as const;

/** Filtro «Plazo» (K.10 a K.13): tickets sin resolver con un plazo vencido, o a tiempo. */
const OPCIONES_DE_PLAZO = [
  { valor: 'vencidos', etiqueta: 'Vencidos' },
  { valor: 'en_plazo', etiqueta: 'En plazo' },
] as const;

const COLUMNAS: ColumnaDeTabla<FilaDeTicket, OrdenDeTickets>[] = [
  {
    clave: 'folio',
    titulo: 'Folio',
    celda: (fila) => (
      <Link href={`/soporte/${fila.id}`} className="whitespace-nowrap hover:underline">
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
    clave: 'categoria',
    titulo: 'Categoría',
    celda: (fila) => (
      <span className="block max-w-48 min-w-28 whitespace-normal">{fila.categoria}</span>
    ),
  },
  {
    clave: 'registradoPor',
    titulo: 'Registrado por',
    celda: (fila) => (
      <span className="block max-w-56 min-w-36 whitespace-normal">
        {fila.registradoPor}
        <span className="block text-muted-foreground">{fila.unidad}</span>
      </span>
    ),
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
 * Gestión de tickets (K.3 a K.7, K.9): los tickets de todas las personas de las unidades a cargo de
 * soporte, con búsqueda por folio o título, filtros por estado, nivel, categoría y responsable, orden
 * y paginación en el servidor. Lo ve quien tiene `soporte.ver_todos` o `soporte.gestionar`.
 */
export default async function GestionDeTickets({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirAlgunPermisoEnPagina(['soporte.ver_todos', 'soporte.gestionar']);
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_GESTION_DE_TICKETS);
  const [{ filas, total }, opciones] = await Promise.all([
    listarTicketsDeSoporte(usuario, parametros),
    opcionesDeLosListadosDeTickets(usuario),
  ]);
  const filtrado = Boolean(parametros.busqueda) || Object.keys(parametros.filtros).length > 0;

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Soporte</h1>
        <p className="max-w-2xl text-muted-foreground">
          Los tickets de todas las personas de las unidades a su cargo. Abra un ticket para
          atenderlo y ver su historial de atención.
        </p>
      </div>

      <NavegacionDeSoporte actual={RUTA} deSoporte />

      <FiltrosDeListado
        etiquetaDeBusqueda="Buscar por folio o título"
        filtros={[
          { clave: 'estado', etiqueta: 'Estado', opciones: opciones.estados },
          { clave: 'nivel', etiqueta: 'Nivel', opciones: opciones.niveles },
          { clave: 'categoria', etiqueta: 'Categoría', opciones: opciones.categorias },
          { clave: 'responsable', etiqueta: 'Responsable', opciones: OPCIONES_DE_RESPONSABLE },
          { clave: 'plazo', etiqueta: 'Plazo', opciones: OPCIONES_DE_PLAZO },
        ]}
      />

      <TablaPaginada
        titulo="Gestión de tickets"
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
                titulo: 'No hay tickets',
                descripcion: 'Nadie de las unidades a su cargo ha registrado tickets.',
              }
        }
      />
    </div>
  );
}

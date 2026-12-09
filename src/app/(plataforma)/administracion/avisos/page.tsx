import type { Metadata } from 'next';
import Link from 'next/link';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { Button } from '@/components/ui/button';
import { formatearFechaHora } from '@/lib/formato';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import { ESTADOS_DE_AVISO } from '@/lib/mantenciones';
import {
  LISTADO_DE_AVISOS,
  listarAvisos,
  type FilaDeAviso,
  type OrdenDeAvisos,
} from '@/server/consultas/mantenciones';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Avisos de mantención' };

const RUTA = '/administracion/avisos';

const COLUMNAS: ColumnaDeTabla<FilaDeAviso, OrdenDeAvisos>[] = [
  {
    clave: 'titulo',
    titulo: 'Título',
    celda: (fila) => (
      <Link
        href={`${RUTA}/${fila.id}`}
        className="block max-w-80 min-w-48 whitespace-normal [overflow-wrap:anywhere] hover:underline"
      >
        {fila.titulo}
      </Link>
    ),
  },
  {
    clave: 'inicio',
    titulo: 'Inicio',
    orden: 'inicio',
    celda: (fila) => <span className="whitespace-nowrap">{formatearFechaHora(fila.inicio)}</span>,
  },
  {
    clave: 'fin',
    titulo: 'Fin',
    celda: (fila) => <span className="whitespace-nowrap">{formatearFechaHora(fila.fin)}</span>,
  },
  {
    clave: 'estado',
    titulo: 'Estado',
    celda: (fila) => <EtiquetaEstado {...ESTADOS_DE_AVISO[fila.estado]} />,
  },
  {
    clave: 'marcas',
    titulo: 'Constancias',
    celda: (fila) => (
      <span className="flex flex-wrap gap-1">
        {fila.fueraDePlazo && <EtiquetaEstado etiqueta="Fuera de plazo" tono="advertencia" />}
        {fila.enHorarioLaboral && (
          <EtiquetaEstado etiqueta="En horario laboral" tono="advertencia" />
        )}
        {!fila.fueraDePlazo && !fila.enHorarioLaboral && '—'}
      </span>
    ),
  },
  {
    clave: 'autorizacion',
    titulo: 'Autorización',
    celda: (fila) =>
      fila.autorizada ? (
        <EtiquetaEstado etiqueta="Autorizada" tono="exito" />
      ) : (
        <EtiquetaEstado etiqueta="Sin autorización" tono="neutro" />
      ),
  },
  {
    clave: 'publicadoEn',
    titulo: 'Publicado',
    orden: 'publicadoEn',
    celda: (fila) => (
      <span className="whitespace-nowrap">{formatearFechaHora(fila.publicadoEn)}</span>
    ),
  },
];

/**
 * Avisos de mantención (K.16, K.17; RN-122 y RN-123): las mantenciones avisadas a los usuarios,
 * con su ventana, su estado, las constancias de plazo y horario, y su autorización.
 */
export default async function AvisosDeMantencion({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoNacionalEnPagina('soporte.publicar_avisos');
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_AVISOS);
  const { filas, total } = await listarAvisos(usuario, parametros);

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/administracion">Administración</EnlaceDeRegreso>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Avisos de mantención</h1>
          <p className="max-w-3xl text-muted-foreground">
            Toda mantención se avisa con al menos 48 horas de anticipación, fuera del horario
            laboral y con la autorización del Servicio. Los avisos vigentes se muestran a todos los
            usuarios en la franja superior.
          </p>
        </div>
        <Button asChild>
          <Link href={`${RUTA}/nuevo`}>Publicar aviso</Link>
        </Button>
      </div>

      <FiltrosDeListado
        etiquetaDeBusqueda="Buscar por título"
        filtros={[
          {
            clave: 'estado',
            etiqueta: 'Estado',
            opciones: Object.entries(ESTADOS_DE_AVISO).map(([valor, { etiqueta }]) => ({
              valor,
              etiqueta,
            })),
          },
        ]}
      />

      <TablaPaginada
        titulo="Avisos de mantención"
        ruta={RUTA}
        columnas={COLUMNAS}
        filas={filas}
        claveDeFila={(fila) => fila.id}
        total={total}
        parametros={parametros}
        busqueda={busqueda}
        vacio={{
          titulo: 'No hay avisos de mantención',
          descripcion:
            'No hay avisos que coincidan con la búsqueda o los filtros. Para avisar una mantención, use «Publicar aviso».',
        }}
      />
    </div>
  );
}

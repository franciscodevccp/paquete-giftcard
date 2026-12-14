import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { EncabezadoDeTarjeta } from '@/components/tarjetas/encabezado-de-tarjeta';
import { formatearFechaCalendario, formatearMonto } from '@/lib/formato';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import { TIPOS_DE_DOCUMENTO } from '@/lib/rendiciones';
import {
  LISTADO_DE_GASTOS_DE_LA_TARJETA,
  listarGastosDeLaTarjeta,
  opcionesDeGastosDeLaTarjeta,
  type GastoDeLaTarjeta,
  type OrdenDeGastosDeLaTarjeta,
} from '@/server/consultas/gastos-de-tarjeta';
import { obtenerFichaDeTarjeta } from '@/server/consultas/tarjetas';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Gastos de la tarjeta' };

const COLUMNAS: ColumnaDeTabla<GastoDeLaTarjeta, OrdenDeGastosDeLaTarjeta>[] = [
  {
    clave: 'fecha',
    titulo: 'Fecha de utilización',
    orden: 'fecha',
    celda: (gasto) => formatearFechaCalendario(gasto.fechaUtilizacion),
  },
  {
    clave: 'descripcion',
    titulo: 'Descripción',
    celda: (gasto) => (
      <span className="block max-w-72 min-w-40 whitespace-pre-line [overflow-wrap:anywhere]">
        {gasto.descripcion}
        {gasto.motivoDeAnulacion && (
          <span className="mt-1 block text-xs text-muted-foreground">
            Motivo de la anulación: {gasto.motivoDeAnulacion}
          </span>
        )}
      </span>
    ),
  },
  {
    clave: 'categoria',
    titulo: 'Categoría',
    celda: (gasto) => (
      <span className="block max-w-40 min-w-24 whitespace-normal">{gasto.categoria}</span>
    ),
  },
  {
    clave: 'documento',
    titulo: 'Documento',
    celda: (gasto) => (
      <span className="block max-w-40 min-w-24 whitespace-normal [overflow-wrap:anywhere]">
        {TIPOS_DE_DOCUMENTO[gasto.tipoDocumento]}
        {gasto.numeroDocumento && ` N.º ${gasto.numeroDocumento}`}
      </span>
    ),
  },
  {
    clave: 'monto',
    titulo: 'Monto',
    orden: 'monto',
    alineacion: 'derecha',
    celda: (gasto) => formatearMonto(gasto.monto),
  },
  {
    clave: 'estado',
    titulo: 'Estado',
    celda: (gasto) => <EtiquetaEstado etiqueta={gasto.estado.etiqueta} tono={gasto.estado.tono} />,
  },
  {
    clave: 'rendicion',
    titulo: 'Rendición',
    celda: (gasto) => (
      <span className="flex flex-col items-start gap-1">
        <Link
          href={`/rendiciones/${gasto.rendicion.id}`}
          className="whitespace-nowrap hover:underline"
        >
          {gasto.rendicion.folio}
        </Link>
        <EtiquetaEstado
          etiqueta={gasto.rendicion.estado.etiqueta}
          tono={gasto.rendicion.estado.tono}
        />
      </span>
    ),
  },
];

/**
 * «Gastos» de la ficha de la tarjeta (E.7; T4.5): el historial completo de sus gastos, de todas sus
 * rendiciones, con su estado y la rendición a la que pertenecen, también los quitados o anulados.
 * Lo ve quien ve la tarjeta y tiene `rendiciones.ver`, con los gastos de las rendiciones de su
 * alcance.
 */
export default async function GastosDeLaTarjeta({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  await exigirPermisoEnPagina('tarjetas.ver');
  const usuario = await exigirPermisoEnPagina('rendiciones.ver');
  const { id } = await params;
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_GASTOS_DE_LA_TARJETA);
  const ficha = await obtenerFichaDeTarjeta(usuario, id);
  if (!ficha) notFound();
  const [{ filas, total, vigentes }, opciones] = await Promise.all([
    listarGastosDeLaTarjeta(usuario, ficha.id, parametros),
    opcionesDeGastosDeLaTarjeta(usuario),
  ]);
  const ruta = `/tarjetas/${ficha.id}/gastos`;
  const filtrado = Boolean(parametros.busqueda) || Object.keys(parametros.filtros).length > 0;

  return (
    <div className="space-y-6">
      <EncabezadoDeTarjeta ficha={ficha} actual={ruta} />
      <p className="max-w-3xl text-muted-foreground">
        Todos los gastos de la tarjeta, de todas sus rendiciones, con su estado y la rendición a la
        que pertenecen. Un gasto quitado o anulado sigue en la lista y no suma.
      </p>
      <FiltrosDeListado
        etiquetaDeBusqueda="Buscar por descripción, número de documento o folio"
        filtros={[{ clave: 'estado', etiqueta: 'Estado', opciones: opciones.estados }]}
      />
      <TablaPaginada
        titulo={`Gastos de la tarjeta ${ficha.identificador}`}
        ruta={ruta}
        columnas={COLUMNAS}
        filas={filas}
        claveDeFila={(gasto) => gasto.id}
        total={total}
        parametros={parametros}
        busqueda={busqueda}
        pie={{
          // Un gasto quitado o anulado (RN-40) sigue en la lista y no suma.
          titulo: total > vigentes.cantidad ? 'Total, sin los gastos anulados' : 'Total',
          celdas: { monto: formatearMonto(vigentes.monto) },
        }}
        vacio={
          filtrado
            ? {
                titulo: 'No hay gastos con estos filtros',
                descripcion: 'Revise la búsqueda o quite el filtro de estado.',
              }
            : {
                titulo: 'Sin gastos',
                descripcion:
                  'Esta tarjeta todavía no tiene gastos en rendiciones que usted pueda ver.',
              }
        }
      />
    </div>
  );
}

import type { Metadata } from 'next';
import Link from 'next/link';

import { BotonExportar } from '@/components/comunes/boton-exportar';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { Button } from '@/components/ui/button';
import { formatearFechaCalendario, formatearFechaHora, formatearMonto } from '@/lib/formato';
import {
  enlaceDeListado,
  leerParametrosDeListado,
  type ParametrosDeBusqueda,
} from '@/lib/listados';
import {
  LISTADO_DE_TARJETAS,
  listarTarjetas,
  loteDelFiltro,
  opcionesDelListadoDeTarjetas,
  type FilaDeTarjeta,
  type OrdenDeTarjetas,
} from '@/server/consultas/listado-de-tarjetas';
import { tienePermiso } from '@/server/permisos/verificar';
import { motivoParaNoExportar } from '@/server/servicios/exportaciones';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Tarjetas' };

const RUTA = '/tarjetas';

const SIN_DATO = <span className="text-muted-foreground">—</span>;

const COLUMNAS: ColumnaDeTabla<FilaDeTarjeta, OrdenDeTarjetas>[] = [
  {
    clave: 'identificador',
    titulo: 'Identificador',
    orden: 'identificador',
    celda: (fila) => (
      <Link href={`${RUTA}/${fila.id}`} className="break-all hover:underline">
        {fila.identificador}
      </Link>
    ),
  },
  {
    clave: 'proveedor',
    titulo: 'Proveedor',
    celda: (fila) => (
      <span className="block max-w-56 min-w-32 whitespace-normal">{fila.proveedor}</span>
    ),
  },
  {
    clave: 'monto',
    titulo: 'Monto asignado',
    orden: 'monto',
    alineacion: 'derecha',
    celda: (fila) => formatearMonto(fila.montoInicial),
  },
  {
    clave: 'saldo',
    titulo: 'Saldo disponible',
    alineacion: 'derecha',
    celda: (fila) => formatearMonto(fila.saldoDisponible),
  },
  {
    clave: 'estado',
    titulo: 'Estado',
    celda: (fila) => (
      <span className="flex min-w-28 flex-col items-start gap-1">
        <EtiquetaEstado etiqueta={fila.estado.etiqueta} tono={fila.estado.tono} />
        {fila.subestado && <span className="text-xs text-muted-foreground">{fila.subestado}</span>}
      </span>
    ),
  },
  {
    clave: 'unidad',
    titulo: 'Unidad que custodia',
    celda: (fila) => (
      <span className="block max-w-64 min-w-40 whitespace-normal">{fila.unidad}</span>
    ),
  },
  {
    clave: 'responsable',
    titulo: 'Responsable',
    celda: (fila) =>
      fila.responsable ? (
        <span className="block max-w-48 min-w-32 whitespace-normal">{fila.responsable}</span>
      ) : (
        SIN_DATO
      ),
  },
  {
    clave: 'adquisicion',
    titulo: 'Adquisición',
    orden: 'adquisicion',
    celda: (fila) => formatearFechaCalendario(fila.fechaAdquisicion),
  },
  {
    clave: 'vencimiento',
    titulo: 'Vencimiento',
    orden: 'vencimiento',
    celda: (fila) =>
      fila.fechaVencimiento ? formatearFechaCalendario(fila.fechaVencimiento) : SIN_DATO,
  },
];

/**
 * Listado de tarjetas (C.8, J.10): las que custodian las unidades del alcance del usuario, con
 * búsqueda por identificador, filtros en la URL, orden, paginación en el servidor y exportación a
 * Excel. La columna «Responsable» es el de la asignación vigente (desde T3.2).
 */
export default async function Tarjetas({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('tarjetas.ver');
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_TARJETAS);
  const loteId = parametros.filtros.lote;
  const [{ filas, total }, opciones, lote] = await Promise.all([
    listarTarjetas(usuario, parametros),
    opcionesDelListadoDeTarjetas(usuario),
    loteId ? loteDelFiltro(usuario, loteId) : null,
  ]);
  const puedeRegistrar = tienePermiso(usuario, 'tarjetas.crear');
  const puedeCargar = tienePermiso(usuario, 'tarjetas.cargar_masivo');
  const filtrado = Boolean(parametros.busqueda) || Object.keys(parametros.filtros).length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Tarjetas</h1>
          <p className="max-w-2xl text-muted-foreground">
            Las tarjetas que custodian las unidades a su cargo, con su estado, su monto y su saldo.
            Abra una tarjeta para ver su ficha y su trazabilidad.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {puedeRegistrar && (
            <Button asChild>
              <Link href={`${RUTA}/nueva`}>Registrar tarjeta</Link>
            </Button>
          )}
          {puedeCargar && (
            <Button asChild variant="outline">
              <Link href={`${RUTA}/carga-masiva`}>Carga masiva</Link>
            </Button>
          )}
          {tienePermiso(usuario, 'reportes.exportar') && (
            <BotonExportar
              href={enlaceDeListado('/api/exportaciones/tarjetas', busqueda, { pagina: null })}
              motivoDeshabilitado={motivoParaNoExportar(total)}
            />
          )}
        </div>
      </div>

      {loteId && (
        <p
          role="status"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border bg-muted/40 px-3 py-2 text-sm"
        >
          <span>
            {lote
              ? `Tarjetas del lote «${lote.archivo}», cargado el ${formatearFechaHora(lote.fecha)}.`
              : 'Tarjetas del lote de carga elegido.'}
          </span>
          <Link
            href={enlaceDeListado(RUTA, busqueda, { lote: null, pagina: null })}
            className="inline-flex min-h-11 items-center font-medium underline md:min-h-0"
          >
            Ver todas las tarjetas
          </Link>
        </p>
      )}

      <FiltrosDeListado
        etiquetaDeBusqueda="Buscar por identificador"
        filtros={[
          { clave: 'estado', etiqueta: 'Estado', opciones: opciones.estados },
          { clave: 'proveedor', etiqueta: 'Proveedor', opciones: opciones.proveedores },
          { clave: 'origen', etiqueta: 'Número de origen', tipo: 'texto' },
          { clave: 'region', etiqueta: 'Región', opciones: opciones.regiones },
          { clave: 'unidad', etiqueta: 'Unidad que custodia', opciones: opciones.unidades },
          { clave: 'desde', etiqueta: 'Adquirida desde', tipo: 'dia' },
          { clave: 'hasta', etiqueta: 'Adquirida hasta', tipo: 'dia' },
        ]}
      />

      <TablaPaginada
        titulo="Tarjetas"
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
                titulo: 'No hay tarjetas con estos filtros',
                descripcion: 'Revise la búsqueda o quite algún filtro.',
              }
            : {
                titulo: 'No hay tarjetas',
                descripcion: puedeRegistrar
                  ? 'Las unidades a su cargo todavía no custodian tarjetas. Regístrelas una a una o con la carga masiva.'
                  : 'Las unidades a su cargo todavía no custodian tarjetas.',
              }
        }
      />
    </div>
  );
}

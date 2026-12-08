import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { EncabezadoDeTarjeta } from '@/components/tarjetas/encabezado-de-tarjeta';
import { formatearFechaHora, formatearMonto } from '@/lib/formato';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  LISTADO_DE_MOVIMIENTOS,
  listarMovimientosDeTarjeta,
  obtenerFichaDeTarjeta,
  type FilaDeMovimiento,
} from '@/server/consultas/tarjetas';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Historial de movimientos de la tarjeta' };

const SIN_DATO = <span className="text-muted-foreground">—</span>;

/** Estado con que quedó la tarjeta y, si cambió, el que tenía antes. */
function EstadoDelMovimiento({ fila }: { fila: FilaDeMovimiento }) {
  if (!fila.estadoNuevo) return SIN_DATO;
  const cambio = fila.estadoAnterior && fila.estadoAnterior.etiqueta !== fila.estadoNuevo.etiqueta;
  return (
    <span className="flex min-w-40 flex-wrap items-center gap-1">
      {cambio && fila.estadoAnterior && (
        <>
          <EtiquetaEstado etiqueta={fila.estadoAnterior.etiqueta} tono={fila.estadoAnterior.tono} />
          <span aria-hidden>→</span>
          <span className="sr-only">pasa a</span>
        </>
      )}
      <EtiquetaEstado etiqueta={fila.estadoNuevo.etiqueta} tono={fila.estadoNuevo.tono} />
    </span>
  );
}

/** Unidad que entrega y unidad que recibe la custodia, o la unidad donde se registró. */
function CustodiaDelMovimiento({ fila }: { fila: FilaDeMovimiento }) {
  if (!fila.unidadOrigen && !fila.unidadDestino) return SIN_DATO;
  return (
    <span className="block max-w-xs min-w-48 whitespace-normal">
      {fila.unidadOrigen && (
        <span className="block">
          {fila.unidadOrigen}
          {fila.unidadDestino && (
            <>
              {' '}
              <span aria-hidden>→</span>
              <span className="sr-only">pasa a</span>
            </>
          )}
        </span>
      )}
      {fila.unidadDestino && <span className="block">{fila.unidadDestino}</span>}
    </span>
  );
}

/** Monto del movimiento. En un ajuste, el monto anterior y el nuevo (C.5, C.9). */
function MontoDelMovimiento({ fila }: { fila: FilaDeMovimiento }) {
  if (fila.monto === null) return SIN_DATO;
  if (fila.montoAnterior === null) return formatearMonto(fila.monto);
  return (
    <span className="whitespace-nowrap">
      {formatearMonto(fila.montoAnterior)} <span aria-hidden>→</span>
      <span className="sr-only">pasa a</span> {formatearMonto(fila.monto)}
    </span>
  );
}

/** Motivo del catálogo y su detalle, o el motivo escrito. */
function MotivoDelMovimiento({ fila }: { fila: FilaDeMovimiento }) {
  if (!fila.motivo && !fila.detalle) return SIN_DATO;
  return (
    <span className="block max-w-md min-w-56 whitespace-normal">
      {fila.motivo && <span className="block">{fila.motivo}</span>}
      {fila.detalle && (
        <span className={fila.motivo ? 'block text-xs text-muted-foreground' : 'block'}>
          {fila.detalle}
        </span>
      )}
    </span>
  );
}

const COLUMNAS: ColumnaDeTabla<FilaDeMovimiento, 'fecha'>[] = [
  {
    clave: 'fecha',
    titulo: 'Fecha y hora',
    orden: 'fecha',
    celda: (fila) => <span className="whitespace-nowrap">{formatearFechaHora(fila.fecha)}</span>,
  },
  { clave: 'tipo', titulo: 'Movimiento', celda: (fila) => fila.tipo },
  { clave: 'estado', titulo: 'Estado', celda: (fila) => <EstadoDelMovimiento fila={fila} /> },
  { clave: 'subestado', titulo: 'Subestado', celda: (fila) => fila.subestado ?? SIN_DATO },
  { clave: 'custodia', titulo: 'Custodia', celda: (fila) => <CustodiaDelMovimiento fila={fila} /> },
  {
    clave: 'monto',
    titulo: 'Monto',
    alineacion: 'derecha',
    celda: (fila) => <MontoDelMovimiento fila={fila} />,
  },
  { clave: 'motivo', titulo: 'Motivo', celda: (fila) => <MotivoDelMovimiento fila={fila} /> },
  {
    clave: 'usuario',
    titulo: 'Usuario',
    celda: (fila) => <span className="block min-w-32">{fila.usuario ?? 'Sistema'}</span>,
  },
];

/**
 * Historial de movimientos de la tarjeta (C.9): registro, cambios de estado y de subestado, ajustes
 * de monto, y desde las fases siguientes custodia, asignación, gastos y reintegros, en orden
 * cronológico, con usuario, fecha y motivo. Lo ve quien tiene `tarjetas.ver` sobre la unidad que custodia la tarjeta.
 */
export default async function MovimientosDeLaTarjeta({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('tarjetas.ver');
  const { id } = await params;
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_MOVIMIENTOS);
  const [ficha, movimientos] = await Promise.all([
    obtenerFichaDeTarjeta(usuario, id),
    listarMovimientosDeTarjeta(usuario, id, parametros),
  ]);
  if (!ficha || !movimientos) notFound();
  const ruta = `/tarjetas/${ficha.id}/movimientos`;

  return (
    <div className="space-y-6">
      <EncabezadoDeTarjeta ficha={ficha} actual={ruta} />
      <p className="max-w-2xl text-muted-foreground">
        Todo lo que le pasó a la tarjeta, del movimiento más antiguo al más reciente. Los
        movimientos no se modifican ni se eliminan.
      </p>
      <TablaPaginada
        titulo={`Historial de movimientos de ${ficha.identificador}`}
        ruta={ruta}
        columnas={COLUMNAS}
        filas={movimientos.filas}
        claveDeFila={(fila) => fila.id}
        total={movimientos.total}
        parametros={parametros}
        busqueda={busqueda}
        vacio={{
          titulo: 'Sin movimientos',
          descripcion: 'Esta tarjeta todavía no tiene movimientos.',
        }}
      />
    </div>
  );
}

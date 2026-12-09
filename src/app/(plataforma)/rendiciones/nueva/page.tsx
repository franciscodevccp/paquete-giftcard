import type { Metadata } from 'next';
import Link from 'next/link';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { CrearRendicion } from '@/components/rendiciones/dialogos-de-rendicion';
import { formatearFechaCalendario, formatearMonto } from '@/lib/formato';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  LISTADO_DE_TARJETAS_PARA_RENDIR,
  tarjetasParaRendir,
  type OrdenDeTarjetasParaRendir,
  type TarjetaParaRendir,
} from '@/server/consultas/rendiciones';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Nueva rendición' };

const RUTA = '/rendiciones/nueva';

const COLUMNAS: ColumnaDeTabla<TarjetaParaRendir, OrdenDeTarjetasParaRendir>[] = [
  {
    clave: 'identificador',
    titulo: 'Tarjeta',
    orden: 'identificador',
    celda: (fila) => (
      <span className="block max-w-40 font-medium break-all sm:max-w-none">
        {fila.identificador}
      </span>
    ),
  },
  {
    clave: 'monto',
    titulo: 'Monto asignado',
    alineacion: 'derecha',
    celda: (fila) => formatearMonto(fila.montoInicial),
  },
  {
    clave: 'estado',
    titulo: 'Estado',
    celda: (fila) => <EtiquetaEstado etiqueta={fila.estado.etiqueta} tono={fila.estado.tono} />,
  },
  {
    clave: 'entrega',
    titulo: 'Fecha de entrega',
    celda: (fila) => (fila.fechaEntrega ? formatearFechaCalendario(fila.fechaEntrega) : '—'),
  },
  {
    clave: 'plazo',
    titulo: 'Plazo de rendición',
    orden: 'plazo',
    celda: (fila) =>
      fila.fechaLimiteRendicion
        ? `Hasta el ${formatearFechaCalendario(fila.fechaLimiteRendicion)}`
        : '—',
  },
  {
    clave: 'rendicion',
    titulo: 'Rendición',
    celda: (fila) =>
      fila.abierta ? (
        <span className="flex flex-col gap-1">
          <Link
            href={`/rendiciones/${fila.abierta.id}`}
            className="whitespace-nowrap hover:underline"
          >
            {fila.abierta.folio}
          </Link>
          <EtiquetaEstado etiqueta={fila.abierta.estado.etiqueta} tono={fila.abierta.estado.tono} />
        </span>
      ) : (
        <CrearRendicion tarjeta={{ id: fila.id, identificador: fila.identificador }} />
      ),
  },
];

/**
 * Nueva rendición (E.1; RN-32, RN-47): las tarjetas entregadas a cargo del usuario. «Crear rendición»
 * crea el borrador de la tarjeta y abre su detalle, donde se agregan los gastos. Una tarjeta con una
 * rendición abierta la enlaza, porque no admite otra.
 */
export default async function NuevaRendicion({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('rendiciones.crear');
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_TARJETAS_PARA_RENDIR);
  const { filas, total } = await tarjetasParaRendir(usuario, parametros);

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/rendiciones">Volver a Rendición de gastos</EnlaceDeRegreso>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Nueva rendición</h1>
        <p className="max-w-2xl text-muted-foreground">
          Elija una tarjeta entregada a su cargo para rendir sus gastos. Cada tarjeta tiene una sola
          rendición abierta a la vez.
        </p>
      </div>

      <FiltrosDeListado etiquetaDeBusqueda="Buscar por identificador" />

      <TablaPaginada
        titulo="Tarjetas entregadas a su cargo"
        ruta={RUTA}
        columnas={COLUMNAS}
        filas={filas}
        claveDeFila={(fila) => fila.id}
        total={total}
        parametros={parametros}
        busqueda={busqueda}
        vacio={
          parametros.busqueda
            ? {
                titulo: 'No hay tarjetas con esta búsqueda',
                descripcion: 'Revise el identificador escrito.',
              }
            : {
                titulo: 'No tiene tarjetas entregadas a su cargo',
                descripcion:
                  'Una tarjeta se rinde después de registrar su entrega. Si recibió una tarjeta, pida a su unidad que registre la entrega.',
              }
        }
      />
    </div>
  );
}

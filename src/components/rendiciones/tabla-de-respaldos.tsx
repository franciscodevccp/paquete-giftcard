import Link from 'next/link';

import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import {
  AccionesDeDocumento,
  type DocumentoParaVer,
} from '@/components/documentos/acciones-de-documento';
import { formatearFechaHora, formatearMonto } from '@/lib/formato';
import type { ParametrosDeBusqueda } from '@/lib/listados';
import { formatearTamanoDeArchivo } from '@/lib/repositorio-de-documentos';
import type {
  OrdenDeRespaldos,
  ParametrosDeRespaldos,
  RespaldoListado,
} from '@/server/consultas/respaldos';

/* Un dato largo sin espacios, como el nombre de un archivo, se parte antes de desbordar la página. */
const PARTIR = 'block whitespace-normal [overflow-wrap:anywhere]';

/** El respaldo en la vista previa común del repositorio (T8.1), con quién lo cargó y cómo. */
function paraVer(respaldo: RespaldoListado): DocumentoParaVer {
  return {
    id: respaldo.id,
    nombre: respaldo.nombre,
    tipo: respaldo.tipoDocumental,
    formato: respaldo.formato,
    vista: respaldo.vista,
    tamano: formatearTamanoDeArchivo(respaldo.tamanoBytes),
    sha256: respaldo.sha256,
    origen: `Cargado por ${respaldo.subidoPor} el ${formatearFechaHora(respaldo.subidoEn)} · ${respaldo.origen}`,
    puedeDescargar: respaldo.puedeDescargar,
  };
}

function columnas(
  rendicionId: string,
  conGasto: boolean,
): ColumnaDeTabla<RespaldoListado, OrdenDeRespaldos>[] {
  return [
    {
      clave: 'archivo',
      titulo: 'Archivo',
      orden: 'nombre',
      celda: (respaldo) => (
        <span className={`${PARTIR} max-w-48 min-w-28`}>
          <Link href={`/documentos/${respaldo.id}`} className="hover:underline">
            {respaldo.nombre}
          </Link>
          <span className="block text-xs font-normal text-muted-foreground">
            {respaldo.formato}
          </span>
        </span>
      ),
    },
    ...(conGasto
      ? [
          {
            clave: 'gasto',
            titulo: 'Respaldo de',
            celda: (respaldo: RespaldoListado) =>
              respaldo.gasto ? (
                <span className={`${PARTIR} max-w-56 min-w-36`}>
                  <Link
                    href={`/rendiciones/${rendicionId}/gastos/${respaldo.gasto.id}`}
                    className="hover:underline"
                  >
                    {respaldo.gasto.descripcion}
                  </Link>
                  <span className="block text-xs text-muted-foreground">
                    Gasto de {formatearMonto(respaldo.gasto.monto)}
                  </span>
                </span>
              ) : (
                'La rendición'
              ),
          },
        ]
      : []),
    {
      clave: 'tipo',
      titulo: 'Tipo de documento',
      celda: (respaldo) => (
        <span className={`${PARTIR} max-w-40 min-w-24`}>{respaldo.tipoDocumental}</span>
      ),
    },
    {
      clave: 'origen',
      titulo: 'Origen',
      celda: (respaldo) => <span className={`${PARTIR} max-w-32 min-w-24`}>{respaldo.origen}</span>,
    },
    {
      clave: 'cargado',
      titulo: 'Cargado',
      orden: 'subido',
      celda: (respaldo) => (
        <span className={`${PARTIR} max-w-44 min-w-32`}>
          {formatearFechaHora(respaldo.subidoEn)}
          <span className="block text-xs text-muted-foreground">{respaldo.subidoPor}</span>
        </span>
      ),
    },
    {
      clave: 'estado',
      titulo: 'Estado',
      celda: (respaldo) => (
        <EtiquetaEstado etiqueta={respaldo.estado.etiqueta} tono={respaldo.estado.tono} />
      ),
    },
    {
      clave: 'acciones',
      titulo: 'Acciones',
      celda: (respaldo) => <AccionesDeDocumento documento={paraVer(respaldo)} />,
    },
  ];
}

/**
 * Respaldos de una rendición o de uno de sus gastos (E.6): archivo, tipo de documento, origen (la
 * cámara del teléfono o un archivo del equipo), quién lo cargó y cuándo, con «Vista previa» y, con
 * `documentos.descargar`, «Descargar», las mismas del repositorio (T8.1). En la pestaña
 * «Documentos» dice además de qué es respaldo. El nombre abre la ficha del respaldo, con sus
 * versiones, y un respaldo anulado sigue en la lista con su estado (T8.2).
 */
export function TablaDeRespaldos({
  rendicionId,
  ruta,
  respaldos,
  parametros,
  busqueda,
  conGasto = false,
  vacio,
}: {
  rendicionId: string;
  /** Ruta de la página, para los enlaces de orden y de página. */
  ruta: string;
  respaldos: { filas: RespaldoListado[]; total: number };
  parametros: ParametrosDeRespaldos;
  busqueda: ParametrosDeBusqueda;
  /** Agrega la columna «Respaldo de»: el gasto, o la rendición si es general. */
  conGasto?: boolean;
  vacio: { titulo: string; descripcion: string };
}) {
  return (
    <TablaPaginada
      titulo="Respaldos"
      ruta={ruta}
      columnas={columnas(rendicionId, conGasto)}
      filas={respaldos.filas}
      claveDeFila={(respaldo) => respaldo.id}
      total={respaldos.total}
      parametros={parametros}
      busqueda={busqueda}
      vacio={vacio}
    />
  );
}

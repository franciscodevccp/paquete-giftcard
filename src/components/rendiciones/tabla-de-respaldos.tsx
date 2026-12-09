import Link from 'next/link';

import { BotonExportar } from '@/components/comunes/boton-exportar';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { VistaPreviaDeRespaldo } from '@/components/rendiciones/vista-previa-de-respaldo';
import { formatearFechaHora, formatearMonto } from '@/lib/formato';
import type { ParametrosDeBusqueda } from '@/lib/listados';
import type {
  OrdenDeRespaldos,
  ParametrosDeRespaldos,
  RespaldoListado,
} from '@/server/consultas/respaldos';

/* Un dato largo sin espacios, como el nombre de un archivo, se parte antes de desbordar la página. */
const PARTIR = 'block whitespace-normal [overflow-wrap:anywhere]';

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
          {respaldo.nombre}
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
      clave: 'acciones',
      titulo: 'Acciones',
      celda: (respaldo) => (
        <span className="flex flex-wrap items-start gap-2">
          <VistaPreviaDeRespaldo respaldo={respaldo} />
          {respaldo.puedeDescargar && (
            <BotonExportar
              href={`/api/documentos/${respaldo.id}`}
              motivoDeshabilitado={null}
              texto="Descargar"
              textoEnCurso="Descargando…"
              mensajeDeExito={`Se descargó el respaldo «${respaldo.nombre}».`}
            />
          )}
        </span>
      ),
    },
  ];
}

/**
 * Respaldos de una rendición o de uno de sus gastos (E.6): archivo, tipo de documento, origen (la
 * cámara del teléfono o un archivo del equipo), quién lo cargó y cuándo, con «Vista previa» y, con
 * `documentos.descargar`, «Descargar». En la pestaña «Documentos» dice además de qué es respaldo.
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

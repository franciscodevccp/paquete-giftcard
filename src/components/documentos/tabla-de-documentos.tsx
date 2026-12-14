import Link from 'next/link';

import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { formatearFechaHora } from '@/lib/formato';
import type { ParametrosDeBusqueda, ParametrosDeListado } from '@/lib/listados';
import { formatearTamanoDeArchivo, huellaAbreviada } from '@/lib/repositorio-de-documentos';
import type {
  FilaDeDocumento,
  OrdenDeDocumentos,
} from '@/server/consultas/repositorio-de-documentos';

import { AccionesDeDocumento } from './acciones-de-documento';

const COLUMNAS: ColumnaDeTabla<FilaDeDocumento, OrdenDeDocumentos>[] = [
  {
    clave: 'nombre',
    titulo: 'Documento',
    orden: 'nombre',
    celda: (fila) => (
      <Link
        href={`/documentos/${fila.id}`}
        className="block max-w-56 min-w-36 whitespace-normal [overflow-wrap:anywhere] hover:underline"
      >
        {fila.nombre}
      </Link>
    ),
  },
  { clave: 'tipo', titulo: 'Tipo', celda: (fila) => fila.tipo },
  {
    clave: 'registro',
    titulo: 'Registro',
    celda: ({ registro }) => (
      <span className="block max-w-56 min-w-36 whitespace-normal [overflow-wrap:anywhere]">
        {registro.enlace ? (
          <Link href={registro.enlace} className="hover:underline">
            {registro.etiqueta}
          </Link>
        ) : (
          registro.etiqueta
        )}
      </span>
    ),
  },
  {
    clave: 'unidad',
    titulo: 'Unidad',
    celda: (fila) => (
      <span className="block max-w-56 min-w-36 whitespace-normal">{fila.unidad}</span>
    ),
  },
  {
    clave: 'fecha',
    titulo: 'Fecha de carga',
    orden: 'fecha',
    celda: (fila) => formatearFechaHora(fila.subidoEn),
  },
  {
    clave: 'tamano',
    titulo: 'Tamaño',
    orden: 'tamano',
    alineacion: 'derecha',
    celda: (fila) => formatearTamanoDeArchivo(fila.tamanoBytes),
  },
  {
    clave: 'huella',
    titulo: 'Huella SHA-256',
    celda: (fila) => (
      <span className="font-mono text-xs" title={fila.sha256}>
        {huellaAbreviada(fila.sha256)}
      </span>
    ),
  },
  {
    clave: 'estado',
    titulo: 'Estado',
    celda: (fila) => <EtiquetaEstado etiqueta={fila.estado.etiqueta} tono={fila.estado.tono} />,
  },
  {
    clave: 'acciones',
    titulo: 'Acciones',
    celda: (fila) => (
      <AccionesDeDocumento
        documento={{
          id: fila.id,
          nombre: fila.nombre,
          tipo: fila.tipo,
          formato: fila.formato,
          vista: fila.vista,
          tamano: formatearTamanoDeArchivo(fila.tamanoBytes),
          sha256: fila.sha256,
          origen: `${fila.codigoVerificacion ? 'Emitido' : 'Cargado'} por ${fila.subidoPor} el ${formatearFechaHora(fila.subidoEn)}${fila.codigoVerificacion ? ` · Código de verificación ${fila.codigoVerificacion}` : ''}`,
          puedeDescargar: fila.puedeDescargar,
        }}
      />
    ),
  },
];

/**
 * Tabla de documentos del repositorio y de las pestañas «Documentos» (T8.1: I.5, I.6, I.7): nombre,
 * tipo, registro al que pertenece, unidad, fecha de carga, tamaño, huella SHA-256, estado, «Vista
 * previa» y «Descargar», con el contador, el orden y la paginación del servidor.
 */
export function TablaDeDocumentos({
  titulo,
  ruta,
  filas,
  total,
  parametros,
  busqueda,
  vacio,
}: {
  titulo: string;
  ruta: string;
  filas: FilaDeDocumento[];
  total: number;
  parametros: ParametrosDeListado<OrdenDeDocumentos, string>;
  busqueda: ParametrosDeBusqueda;
  vacio: { titulo: string; descripcion: string };
}) {
  return (
    <TablaPaginada
      titulo={titulo}
      ruta={ruta}
      columnas={COLUMNAS}
      filas={filas}
      claveDeFila={(fila) => fila.id}
      total={total}
      parametros={parametros}
      busqueda={busqueda}
      vacio={vacio}
    />
  );
}

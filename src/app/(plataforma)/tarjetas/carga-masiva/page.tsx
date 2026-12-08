import type { Metadata } from 'next';
import Link from 'next/link';

import { BotonExportar } from '@/components/comunes/boton-exportar';
import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { AnularLote } from '@/components/tarjetas/anular-lote';
import { CargaDeTarjetas } from '@/components/tarjetas/carga-de-tarjetas';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { COLUMNAS_DE_LA_CARGA_DE_TARJETAS, ESTADOS_DE_LOTE } from '@/lib/carga-de-tarjetas';
import { formatearEntero, formatearFecha, formatearFechaHora } from '@/lib/formato';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  LISTADO_DE_LOTES,
  listarLotesDeCarga,
  type FilaDeLote,
  type OrdenDeLotes,
} from '@/server/consultas/lotes-de-carga';
import { motivosParaElegir } from '@/server/consultas/tarjetas';
import { leerParametrosDeCarga } from '@/server/parametros';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Carga masiva de tarjetas' };

const RUTA = '/tarjetas/carga-masiva';
const PERMISO = 'tarjetas.cargar_masivo';

/**
 * Carga masiva de tarjetas (C.2, L.5): la plantilla, el archivo que se revisa y se confirma (RN-19 a
 * RN-25) y los lotes de carga a su alcance, que se pueden anular completos (RN-24).
 */
export default async function CargaMasivaDeTarjetas({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina(PERMISO);
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_LOTES);
  const [{ maxFilas }, { filas, total }] = await Promise.all([
    leerParametrosDeCarga(),
    listarLotesDeCarga(usuario, parametros),
  ]);
  const motivos = filas.some((fila) => fila.puedeAnular)
    ? await motivosParaElegir(usuario, PERMISO, 'MOTIVO_ANULACION')
    : [];
  const veTarjetas = tienePermiso(usuario, 'tarjetas.ver');

  const columnas: ColumnaDeTabla<FilaDeLote, OrdenDeLotes>[] = [
    {
      clave: 'fecha',
      titulo: 'Fecha',
      orden: 'fecha',
      celda: (fila) => <span className="whitespace-nowrap">{formatearFechaHora(fila.fecha)}</span>,
    },
    {
      clave: 'archivo',
      titulo: 'Archivo',
      celda: (fila) => <span className="break-all">{fila.archivo}</span>,
    },
    { clave: 'unidad', titulo: 'Unidad', celda: (fila) => fila.unidad },
    {
      clave: 'tarjetas',
      titulo: 'Tarjetas',
      orden: 'tarjetas',
      alineacion: 'derecha',
      celda: (fila) => formatearEntero(fila.tarjetas),
    },
    { clave: 'cargadoPor', titulo: 'Cargado por', celda: (fila) => fila.cargadoPor },
    {
      clave: 'estado',
      titulo: 'Estado',
      celda: (fila) => (
        <div className="space-y-1">
          <EtiquetaEstado {...ESTADOS_DE_LOTE[fila.estado]} />
          {fila.anulacion && (
            <p className="max-w-xs text-xs whitespace-normal text-muted-foreground">
              {fila.anulacion.motivo}
              {fila.anulacion.detalle ? `: ${fila.anulacion.detalle}` : ''}. El{' '}
              {formatearFecha(fila.anulacion.fecha)}, por {fila.anulacion.por}.
            </p>
          )}
        </div>
      ),
    },
    {
      clave: 'acciones',
      titulo: 'Acciones',
      celda: (fila) => (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {veTarjetas && (
            <Link
              href={`/tarjetas?lote=${fila.id}`}
              className="inline-flex min-h-11 items-center font-medium whitespace-nowrap underline md:min-h-0"
            >
              Ver tarjetas
            </Link>
          )}
          {fila.puedeAnular && (
            <AnularLote
              lote={{
                id: fila.id,
                version: fila.version,
                archivo: fila.archivo,
                tarjetas: fila.tarjetas,
              }}
              motivos={motivos}
            />
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-8">
      {veTarjetas && <EnlaceDeRegreso href="/tarjetas">Volver a Tarjetas</EnlaceDeRegreso>}
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Carga masiva de tarjetas</h1>
        <p className="max-w-2xl text-muted-foreground">
          Tres pasos: suba el archivo, revise la vista previa con los errores de cada fila y
          confirme la carga. Si una fila tiene errores, no se carga ninguna. Cada carga queda como
          un lote, con su archivo original guardado.
        </p>
      </div>

      <section aria-labelledby="formato-del-archivo" className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <h2 id="formato-del-archivo" className="text-lg font-semibold">
              Formato del archivo
            </h2>
            <p className="max-w-2xl text-sm text-muted-foreground">
              Una tarjeta por fila, hasta {formatearEntero(maxFilas)} filas. La primera fila lleva
              los nombres de las columnas, con o sin tildes y en cualquier orden. Nunca escriba la
              clave, el PIN ni el código de canje de una tarjeta.
            </p>
          </div>
          <BotonExportar
            href="/api/plantillas/carga-de-tarjetas"
            motivoDeshabilitado={null}
            texto="Descargar plantilla"
            textoEnCurso="Descargando…"
          />
        </div>
        <div className="overflow-x-auto rounded-md border">
          <Table aria-label="Columnas del archivo">
            <TableHeader>
              <TableRow>
                <TableHead>Columna</TableHead>
                <TableHead>Obligatoria</TableHead>
                <TableHead>Contenido</TableHead>
                <TableHead>Ejemplo</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {COLUMNAS_DE_LA_CARGA_DE_TARJETAS.map((columna) => (
                <TableRow key={columna.columna}>
                  <TableCell className="font-medium">{columna.titulo}</TableCell>
                  <TableCell>{columna.obligatoria ? 'Sí' : 'No'}</TableCell>
                  <TableCell className="min-w-64 whitespace-normal">{columna.contenido}</TableCell>
                  <TableCell className="whitespace-nowrap">{columna.ejemplo}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <section aria-labelledby="cargar-archivo" className="space-y-3">
        <h2 id="cargar-archivo" className="text-lg font-semibold">
          Cargar archivo
        </h2>
        <CargaDeTarjetas />
      </section>

      <section aria-labelledby="lotes-de-carga" className="space-y-4">
        <div className="space-y-1">
          <h2 id="lotes-de-carga" className="text-lg font-semibold">
            Lotes de carga
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Un lote se puede anular completo mientras ninguna de sus tarjetas haya sido asignada.
          </p>
        </div>
        <FiltrosDeListado
          etiquetaDeBusqueda="Buscar por archivo"
          filtros={[
            {
              clave: 'estado',
              etiqueta: 'Estado',
              opciones: [
                { valor: 'confirmados', etiqueta: 'Confirmados' },
                { valor: 'anulados', etiqueta: 'Anulados' },
              ],
            },
          ]}
        />
        <TablaPaginada
          titulo="Lotes de carga"
          ruta={RUTA}
          columnas={columnas}
          filas={filas}
          claveDeFila={(fila) => fila.id}
          total={total}
          parametros={parametros}
          busqueda={busqueda}
          vacio={{
            titulo: 'No hay lotes de carga',
            descripcion:
              'No hay lotes que coincidan con la búsqueda o el filtro. Cada archivo que cargue aparecerá aquí.',
          }}
        />
      </section>
    </div>
  );
}

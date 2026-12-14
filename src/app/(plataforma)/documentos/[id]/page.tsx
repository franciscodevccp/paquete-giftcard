import { CircleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { ResultadoDelEvento, UsuarioDelEvento } from '@/components/auditoria/celdas';
import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import {
  NavegacionDeSecciones,
  seccionesDeFicha,
} from '@/components/comunes/navegacion-de-secciones';
import { TablaCompleta, type ColumnaDeTablaCompleta } from '@/components/comunes/tabla-completa';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { AccionesDeDocumento } from '@/components/documentos/acciones-de-documento';
import {
  AnularDocumento,
  NuevaVersionDeDocumento,
} from '@/components/documentos/cambios-de-documento';
import { ACCIONES_DE_LA_BITACORA, nombreDe } from '@/lib/auditoria';
import { formatearFechaHora } from '@/lib/formato';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import { formatearTamanoDeArchivo } from '@/lib/repositorio-de-documentos';
import {
  consultasDelDocumento,
  LISTADO_DEL_HISTORIAL,
  type FilaDeEvento,
} from '@/server/consultas/auditoria';
import {
  fichaDeDocumento,
  type VersionDelDocumento,
} from '@/server/consultas/fichas-de-documentos';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Ficha de documento' };

/** Un texto largo sin espacios, como el nombre de un archivo o una huella, se parte en la pantalla. */
const PARTIDO = 'block max-w-56 min-w-36 whitespace-normal [overflow-wrap:anywhere]';

function columnasDeLasVersiones(): ColumnaDeTablaCompleta<VersionDelDocumento>[] {
  return [
    {
      clave: 'numero',
      titulo: 'Versión',
      alineacion: 'derecha',
      celda: (version) => version.numero,
    },
    {
      clave: 'nombre',
      titulo: 'Documento',
      celda: (version) =>
        version.esEsta ? (
          <span className={PARTIDO}>{version.nombre} (esta versión)</span>
        ) : (
          <Link
            href={`/documentos/${version.id}`}
            className={`${PARTIDO} hover:underline`}
            aria-label={`Abrir la versión ${version.numero}: ${version.nombre}`}
          >
            {version.nombre}
          </Link>
        ),
    },
    {
      clave: 'estado',
      titulo: 'Estado',
      celda: (version) => (
        <EtiquetaEstado etiqueta={version.estado.etiqueta} tono={version.estado.tono} />
      ),
    },
    {
      clave: 'carga',
      titulo: 'Cargada',
      celda: (version) => (
        <span className={PARTIDO}>
          {formatearFechaHora(version.subidoEn)}, por {version.subidoPor}
        </span>
      ),
    },
    {
      clave: 'motivo',
      titulo: 'Motivo',
      celda: (version) => (
        <span className="block max-w-xl min-w-48 whitespace-normal [overflow-wrap:anywhere]">
          {version.motivo ?? 'Versión inicial'}
        </span>
      ),
    },
  ];
}

/** Con `auditoria.ver_bitacora`, la fecha de cada consulta abre su evento en la bitácora. */
function columnasDeLasConsultas(
  enlazarAlDetalle: boolean,
): ColumnaDeTabla<FilaDeEvento, 'fecha'>[] {
  return [
    {
      clave: 'fecha',
      titulo: 'Fecha y hora',
      orden: 'fecha',
      celda: (fila) =>
        enlazarAlDetalle ? (
          <Link
            href={`/auditoria/bitacora/${fila.id}`}
            className="hover:underline"
            aria-label={`Ver el evento N.° ${fila.id} en la bitácora`}
          >
            {formatearFechaHora(fila.fecha)}
          </Link>
        ) : (
          formatearFechaHora(fila.fecha)
        ),
    },
    {
      clave: 'usuario',
      titulo: 'Usuario',
      celda: (fila) => <UsuarioDelEvento usuario={fila.usuario} />,
    },
    {
      clave: 'accion',
      titulo: 'Consulta',
      celda: (fila) => nombreDe(ACCIONES_DE_LA_BITACORA, fila.accion),
    },
    {
      clave: 'resultado',
      titulo: 'Resultado',
      celda: (fila) => <ResultadoDelEvento resultado={fila.resultado} />,
    },
  ];
}

/**
 * Ficha de un documento (I.7, I.8; RN-101, RN-104; docs/06-modulos-y-pantallas.md, sección 9): sus
 * datos, su huella, el registro al que pertenece, sus versiones y sus consultas y descargas, con la
 * vista previa y la descarga comunes, y «Nueva versión» y «Anular» para quien puede usarlos.
 */
export default async function FichaDelDocumento({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('documentos.ver');
  const { id } = await params;
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DEL_HISTORIAL);
  const [documento, consultas] = await Promise.all([
    fichaDeDocumento(usuario, id),
    consultasDelDocumento(usuario, id, parametros),
  ]);
  if (!documento || !consultas) notFound();

  const ruta = `/documentos/${documento.id}`;
  const vigente = documento.versiones.find((version) => version.esLaVigente);
  const emitido = documento.codigoVerificacion !== null;
  const queCambia = {
    id: documento.id,
    nombre: documento.nombre,
    numeroVersion: documento.numeroVersion,
  };

  return (
    <div className="space-y-8">
      <EnlaceDeRegreso href="/documentos">Documentos</EnlaceDeRegreso>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 space-y-2">
          <h1 className="text-2xl font-semibold [overflow-wrap:anywhere]">{documento.nombre}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <EtiquetaEstado etiqueta={documento.estado.etiqueta} tono={documento.estado.tono} />
            <span className="text-sm text-muted-foreground">
              {documento.tipo} · Versión {documento.numeroVersion}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AccionesDeDocumento
            documento={{
              id: documento.id,
              nombre: documento.nombre,
              tipo: documento.tipo,
              formato: documento.formato,
              vista: documento.vista,
              tamano: formatearTamanoDeArchivo(documento.tamanoBytes),
              sha256: documento.sha256,
              origen: `${emitido ? 'Emitido' : 'Cargado'} por ${documento.subidoPor} el ${formatearFechaHora(documento.subidoEn)}`,
              puedeDescargar: documento.puedeDescargar,
            }}
          />
          {documento.cambios.nuevaVersion && (
            <NuevaVersionDeDocumento
              documento={queCambia}
              tamanoMaximoMb={documento.tamanoMaximoMb}
            />
          )}
          {documento.cambios.anular && (
            <AnularDocumento documento={queCambia} como={documento.cambios.anular} />
          )}
        </div>
      </div>

      <NavegacionDeSecciones
        etiqueta="Secciones de la ficha"
        secciones={seccionesDeFicha(ruta)}
        actual={ruta}
      />

      {!documento.esVersionVigente && vigente && (
        <div
          role="status"
          className="flex max-w-3xl gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <p>
            Esta es la versión {documento.numeroVersion}, reemplazada. La vigente es la{' '}
            <Link href={`/documentos/${vigente.id}`} className="font-medium underline">
              versión {vigente.numero}
            </Link>
            .
          </p>
        </div>
      )}
      {documento.anulacion && (
        <div
          role="status"
          className="flex max-w-3xl gap-3 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-950"
        >
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <p className="[overflow-wrap:anywhere]">
            Anulado el {formatearFechaHora(documento.anulacion.en)}, por {documento.anulacion.por}.
            Motivo: {documento.anulacion.motivo}
          </p>
        </div>
      )}

      <section aria-labelledby="datos" className="space-y-3">
        <h2 id="datos" className="text-lg font-semibold">
          Datos del documento
        </h2>
        <dl className="grid max-w-3xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Registro</dt>
          <dd className="[overflow-wrap:anywhere]">
            {documento.registro.enlace ? (
              <Link href={documento.registro.enlace} className="hover:underline">
                {documento.registro.etiqueta}
              </Link>
            ) : (
              documento.registro.etiqueta
            )}
          </dd>
          <dt className="text-muted-foreground">Unidad</dt>
          <dd className="[overflow-wrap:anywhere]">{documento.unidad}</dd>
          <dt className="text-muted-foreground">Tipo de documento</dt>
          <dd>{documento.tipo}</dd>
          <dt className="text-muted-foreground">{emitido ? 'Emitido' : 'Cargado'}</dt>
          <dd className="[overflow-wrap:anywhere]">
            {formatearFechaHora(documento.subidoEn)}, por {documento.subidoPor}
          </dd>
          <dt className="text-muted-foreground">Formato</dt>
          <dd>{documento.formato}</dd>
          <dt className="text-muted-foreground">Tamaño</dt>
          <dd>{formatearTamanoDeArchivo(documento.tamanoBytes)}</dd>
          <dt className="text-muted-foreground">Huella SHA-256</dt>
          <dd className="font-mono text-xs break-all">{documento.sha256}</dd>
          <dt className="text-muted-foreground">Versión</dt>
          <dd>
            {documento.numeroVersion}
            {documento.motivoVersion && (
              <span className="block [overflow-wrap:anywhere] text-muted-foreground">
                Motivo: {documento.motivoVersion}
              </span>
            )}
          </dd>
          {documento.codigoVerificacion && (
            <>
              <dt className="text-muted-foreground">Código de verificación</dt>
              <dd className="font-mono">{documento.codigoVerificacion}</dd>
            </>
          )}
        </dl>
      </section>

      <section aria-labelledby="versiones" className="space-y-3">
        <h2 id="versiones" className="text-lg font-semibold">
          Versiones
        </h2>
        <TablaCompleta
          titulo={`Versiones de ${documento.nombre}`}
          columnas={columnasDeLasVersiones()}
          filas={documento.versiones}
          claveDeFila={(version) => version.id}
        />
      </section>

      <section aria-labelledby="consultas" className="space-y-3">
        <div className="space-y-1">
          <h2 id="consultas" className="text-lg font-semibold">
            Consultas y descargas
          </h2>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Las vistas previas, las descargas y las verificaciones de esta versión, de la más
            reciente a la más antigua.
          </p>
        </div>
        <TablaPaginada
          titulo={`Consultas y descargas de ${documento.nombre}`}
          ruta={ruta}
          columnas={columnasDeLasConsultas(tienePermiso(usuario, 'auditoria.ver_bitacora'))}
          filas={consultas.filas}
          claveDeFila={(fila) => fila.id}
          total={consultas.total}
          parametros={parametros}
          busqueda={busqueda}
          vacio={{
            titulo: 'Sin consultas',
            descripcion: 'Nadie ha visto, descargado ni verificado esta versión todavía.',
          }}
        />
      </section>
    </div>
  );
}

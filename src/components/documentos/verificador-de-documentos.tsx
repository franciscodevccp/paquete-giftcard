'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { ShieldAlert, ShieldCheck, ShieldQuestion } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';

import { BotonExportar } from '@/components/comunes/boton-exportar';
import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { BotonEnviar, CampoTexto } from '@/components/comunes/formulario';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  esquemaDeVerificacion,
  normalizarCodigoDeVerificacion,
  type ContenidoDeDocumento,
} from '@/lib/documentos';
import { formatearEntero, formatearFechaHora } from '@/lib/formato';
import { cn } from '@/lib/utils';
import { verificarDocumento } from '@/server/acciones/documentos';
import type { DocumentoVerificado } from '@/server/servicios/documentos';

type Datos = z.input<typeof esquemaDeVerificacion>;
type Verificacion = z.output<typeof esquemaDeVerificacion>;

/** Tamaño máximo del archivo que se compara: los documentos de la plataforma pesan mucho menos. */
const TAMANO_MAXIMO = 20 * 1024 * 1024;

/* Un dato largo sin espacios, como una huella, se parte antes de desbordar la página. */
const DATO = 'min-w-0 [overflow-wrap:anywhere]';

const NO_ENCONTRADO =
  'No encontramos un documento con ese código, o no tiene acceso a él. Revise el código e intente de nuevo.';

/**
 * Formulario de «Verificar documento» (O.4) y su resultado. Con el código que trae la dirección del
 * QR, la verificación corre sola una vez. El resultado muestra si el documento es auténtico, sus
 * datos, el registro con su estado actual, su contenido, «Descargar» si corresponde, y «Comprobar un
 * archivo».
 */
export function VerificadorDeDocumentos({ codigoInicial }: { codigoInicial: string }) {
  const formulario = useForm<Datos, unknown, Verificacion>({
    resolver: zodResolver(esquemaDeVerificacion),
    defaultValues: { codigo: codigoInicial },
  });
  const [enviando, setEnviando] = useState(false);
  const [verificado, setVerificado] = useState<DocumentoVerificado | null>(null);
  const [rechazo, setRechazo] = useState<string | null>(null);
  const iniciada = useRef(false);

  const verificar = useCallback(
    async ({ codigo }: Verificacion) => {
      setEnviando(true);
      try {
        const respuesta = await verificarDocumento({ codigo });
        if (respuesta.ok) {
          setVerificado(respuesta.datos);
          setRechazo(null);
          return;
        }
        setVerificado(null);
        if (respuesta.error.tipo === 'VALIDACION') {
          setRechazo(null);
          aplicarErroresDeCampos(formulario, respuesta.error, ['codigo']);
          return;
        }
        setRechazo(
          respuesta.error.tipo === 'NO_ENCONTRADO'
            ? NO_ENCONTRADO
            : respuesta.error.tipo === 'ERROR_INTERNO'
              ? `${respuesta.error.mensaje} Código: ${respuesta.error.codigo}.`
              : respuesta.error.mensaje,
        );
      } catch {
        setRechazo('No se pudo verificar el código: revise su conexión e intente de nuevo.');
      } finally {
        setEnviando(false);
      }
    },
    [formulario],
  );

  // El QR abre la pantalla con el código: se verifica solo, una vez.
  useEffect(() => {
    if (iniciada.current) return;
    iniciada.current = true;
    if (normalizarCodigoDeVerificacion(codigoInicial)) {
      void formulario.handleSubmit(verificar)();
    }
  }, [codigoInicial, formulario, verificar]);

  return (
    <div className="space-y-6">
      <form
        noValidate
        className="flex max-w-xl flex-col gap-3 sm:flex-row sm:items-start"
        onSubmit={(evento) => void formulario.handleSubmit(verificar)(evento)}
      >
        <div className="min-w-0 flex-1">
          <CampoTexto
            control={formulario.control}
            nombre="codigo"
            etiqueta="Código de verificación"
            descripcion="12 letras y números, como 7KQ2-M9XD-4TRA. También puede pegar la dirección del QR."
            autoComplete="off"
          />
        </div>
        <div className="sm:pt-6">
          <BotonEnviar enviando={enviando} textoEnviando="Verificando…">
            Verificar
          </BotonEnviar>
        </div>
      </form>

      {rechazo && (
        <p role="alert" className="max-w-xl rounded-lg border border-dashed p-4 text-sm">
          {rechazo}
        </p>
      )}

      {verificado && <ResultadoDeVerificacion verificado={verificado} />}
    </div>
  );
}

function Veredicto({ verificado }: { verificado: DocumentoVerificado }) {
  const emitido = formatearFechaHora(verificado.documento.emitidoEn);
  if (verificado.autentico) {
    return (
      <div
        role="status"
        className="flex gap-3 rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-emerald-950"
      >
        <ShieldCheck aria-hidden className="mt-0.5 size-5 shrink-0" />
        <div className="space-y-1">
          <h2 className="font-semibold">Documento auténtico</h2>
          <p className="text-sm">
            La plataforma emitió este documento el {emitido}, y su contenido y su archivo no
            cambiaron desde entonces. Compare el folio, los datos y las tarjetas con los del
            documento que tiene a la vista.
          </p>
        </div>
      </div>
    );
  }
  if (verificado.contenidoIntegro && verificado.archivo === 'NO_DISPONIBLE') {
    return (
      <div
        role="status"
        className="flex gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950"
      >
        <ShieldQuestion aria-hidden className="mt-0.5 size-5 shrink-0" />
        <div className="space-y-1">
          <h2 className="font-semibold">No se pudo comprobar el archivo</h2>
          <p className="text-sm">
            El código corresponde a un documento que la plataforma emitió el {emitido}, pero ahora
            no se puede leer su archivo. Intente de nuevo más tarde y, si se repite, escriba a
            soporte.
          </p>
        </div>
      </div>
    );
  }
  return (
    <div
      role="alert"
      className="flex gap-3 rounded-lg border border-red-300 bg-red-50 p-4 text-red-950"
    >
      <ShieldAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
      <div className="space-y-1">
        <h2 className="font-semibold">El documento no coincide con el que emitió la plataforma</h2>
        <p className="text-sm">
          Lo que la plataforma guardó de este documento cambió desde que lo emitió. No lo dé por
          válido y escriba a soporte.
        </p>
      </div>
    </div>
  );
}

/** El tipo de registro del documento, como lo dicen sus pantallas. */
const NOMBRE_DEL_REGISTRO = {
  Asignacion: 'Asignación',
  Traspaso: 'Traspaso de custodia',
  Rendicion: 'Rendición',
} as const;

function ResultadoDeVerificacion({ verificado }: { verificado: DocumentoVerificado }) {
  const { documento, registro, contenido } = verificado;

  return (
    <div className="max-w-4xl space-y-6">
      <Veredicto verificado={verificado} />

      <section aria-labelledby="datos-del-documento" className="space-y-3">
        <h2 id="datos-del-documento" className="text-lg font-semibold">
          {documento.titulo} {documento.folio}
        </h2>
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Emitido el</dt>
          <dd>{formatearFechaHora(documento.emitidoEn)}</dd>
          <dt className="text-muted-foreground">Usuario emisor</dt>
          <dd className={DATO}>{documento.emisor}</dd>
          <dt className="text-muted-foreground">Código de verificación</dt>
          <dd className="font-mono">{documento.codigo}</dd>
          <dt className="text-muted-foreground">Huella del contenido (SHA-256)</dt>
          <dd className={cn(DATO, 'font-mono text-xs')}>{documento.huellaContenido}</dd>
          <dt className="text-muted-foreground">Huella del archivo (SHA-256)</dt>
          <dd className={cn(DATO, 'font-mono text-xs')}>{documento.sha256}</dd>
          <dt className="text-muted-foreground">{NOMBRE_DEL_REGISTRO[registro.tipo]}</dt>
          <dd className="flex flex-wrap items-center gap-2">
            <Link href={registro.ruta} className="font-medium hover:underline">
              {registro.folio}
            </Link>
            <EtiquetaEstado etiqueta={registro.estado.etiqueta} tono={registro.estado.tono} />
            <span className="text-muted-foreground">(estado actual)</span>
          </dd>
        </dl>
        {verificado.descargar && (
          <div className="flex">
            <BotonExportar
              href={`/api/documentos/${documento.id}`}
              motivoDeshabilitado={null}
              texto="Descargar"
              textoEnCurso="Descargando…"
              mensajeDeExito={`Se descargó el ${documento.titulo.toLowerCase()}.`}
            />
          </div>
        )}
      </section>

      <ComprobarArchivo sha256={documento.sha256} />

      <ContenidoDelDocumento contenido={contenido} />
    </div>
  );
}

/** SHA-256 de un archivo, calculado en el navegador: el archivo no sale del equipo. */
async function huellaEnElNavegador(archivo: File): Promise<string> {
  const huella = await crypto.subtle.digest('SHA-256', await archivo.arrayBuffer());
  return Array.from(new Uint8Array(huella), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

type Comparacion = { archivo: string; resultado: 'COINCIDE' | 'NO_COINCIDE' | 'ERROR' };

/**
 * «Comprobar un archivo»: la persona elige el PDF que recibió y la pantalla compara su huella con la
 * del documento. El archivo no se sube.
 */
function ComprobarArchivo({ sha256 }: { sha256: string }) {
  const [comparacion, setComparacion] = useState<Comparacion | null>(null);

  async function comprobar(archivo: File | undefined) {
    if (!archivo) return;
    if (archivo.size > TAMANO_MAXIMO) {
      setComparacion({ archivo: archivo.name, resultado: 'NO_COINCIDE' });
      return;
    }
    try {
      const huella = await huellaEnElNavegador(archivo);
      setComparacion({
        archivo: archivo.name,
        resultado: huella === sha256 ? 'COINCIDE' : 'NO_COINCIDE',
      });
    } catch {
      setComparacion({ archivo: archivo.name, resultado: 'ERROR' });
    }
  }

  return (
    <section aria-labelledby="comprobar-un-archivo" className="space-y-2 rounded-lg border p-4">
      <h2 id="comprobar-un-archivo" className="font-semibold">
        Comprobar un archivo
      </h2>
      <p className="text-sm text-muted-foreground">
        Elija el PDF que recibió. La plataforma calcula su huella en este equipo, sin subirlo, y la
        compara con la del documento.
      </p>
      <Input
        type="file"
        accept="application/pdf,.pdf"
        aria-label="PDF por comprobar"
        className="max-w-sm"
        onChange={(evento) => void comprobar(evento.target.files?.[0])}
      />
      {comparacion && (
        <p
          role="status"
          className={cn(
            'text-sm [overflow-wrap:anywhere]',
            comparacion.resultado === 'COINCIDE' ? 'text-emerald-800' : 'text-red-800',
          )}
        >
          {comparacion.resultado === 'COINCIDE'
            ? `El archivo «${comparacion.archivo}» es el documento que emitió la plataforma.`
            : comparacion.resultado === 'NO_COINCIDE'
              ? `El archivo «${comparacion.archivo}» no es el documento que emitió la plataforma, o fue modificado.`
              : `No se pudo leer el archivo «${comparacion.archivo}». Intente de nuevo.`}
        </p>
      )}
    </section>
  );
}

/** Los textos del documento, como se guardaron al emitirlo. */
function ContenidoDelDocumento({ contenido }: { contenido: ContenidoDeDocumento }) {
  const { tabla } = contenido;
  return (
    <section aria-labelledby="contenido-del-documento" className="space-y-4">
      <div className="space-y-1">
        <h2 id="contenido-del-documento" className="text-lg font-semibold">
          Contenido del documento
        </h2>
        <p className="text-sm text-muted-foreground">
          Lo que dice el documento, tal como la plataforma lo emitió.
        </p>
      </div>
      {contenido.secciones.map((seccion) => (
        <div key={seccion.titulo} className="space-y-2">
          <h3 className="font-medium">{seccion.titulo}</h3>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
            {seccion.datos.map((dato) => (
              <div key={dato.etiqueta} className="contents">
                <dt className="text-muted-foreground">{dato.etiqueta}</dt>
                <dd className={cn(DATO, 'whitespace-pre-line')}>{dato.valor}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
      <div className="space-y-2">
        <h3 className="font-medium">{tabla.titulo}</h3>
        <p className="text-sm text-muted-foreground">
          {tabla.filas.length === 1 ? '1 fila' : `${formatearEntero(tabla.filas.length)} filas`}
        </p>
        <div className="rounded-lg border">
          <Table aria-label={tabla.titulo}>
            <TableHeader>
              <TableRow>
                {tabla.columnas.map((columna) => (
                  <TableHead key={columna.titulo} className={cn(columna.derecha && 'text-right')}>
                    {columna.titulo}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {tabla.filas.map((fila, indice) => (
                <TableRow key={indice}>
                  {fila.map((celda, columna) => (
                    <TableCell
                      key={columna}
                      className={cn(
                        tabla.columnas[columna]?.derecha && 'text-right tabular-nums',
                        tabla.columnas[columna]?.expandir && 'break-all whitespace-normal',
                      )}
                    >
                      {celda}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
            {tabla.total && (
              <TableFooter>
                <TableRow>
                  {tabla.total.map((celda, columna) => (
                    <TableCell
                      key={columna}
                      className={cn(
                        'font-medium',
                        tabla.columnas[columna]?.derecha && 'text-right tabular-nums',
                      )}
                    >
                      {celda}
                    </TableCell>
                  ))}
                </TableRow>
              </TableFooter>
            )}
          </Table>
        </div>
      </div>
      {contenido.nota && <p className="text-sm">{contenido.nota}</p>}
      {contenido.firmas.length > 0 && (
        <div className="space-y-1 text-sm">
          <h3 className="font-medium">Firmas</h3>
          <ul className="space-y-1">
            {contenido.firmas.map((firma) => (
              <li key={firma.rol}>
                <span className="text-muted-foreground">{firma.rol}:</span> {firma.nombre}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

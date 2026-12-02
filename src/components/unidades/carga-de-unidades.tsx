'use client';

import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';

import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useFormularioListo } from '@/hooks/use-formulario-listo';
import { formatearEntero } from '@/lib/formato';
import { nombreDeRegion } from '@/lib/regiones';
import { NOMBRES_DE_TIPO } from '@/lib/unidades';
import { cargarArchivoDeUnidades, revisarArchivoDeUnidades } from '@/server/acciones/unidades';
import type { RevisionDeCarga } from '@/server/servicios/carga-de-unidades';

/** «1 unidad», «2 unidades». */
function cantidad(numero: number, singular: string, plural: string): string {
  return `${formatearEntero(numero)} ${numero === 1 ? singular : plural}`;
}

/** «Se cargó 1 unidad.», «Se cargaron 2 unidades.» */
function textoDeCarga(creadas: number): string {
  return `${creadas === 1 ? 'Se cargó' : 'Se cargaron'} ${cantidad(creadas, 'unidad', 'unidades')}.`;
}

/**
 * Carga masiva de unidades (J.9, L.5): primero se revisa el archivo y se muestra cada fila con sus
 * errores; la carga se confirma solo si ninguna fila tiene errores, y entonces se guardan todas.
 */
export function CargaDeUnidades() {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [revision, setRevision] = useState<RevisionDeCarga | null>(null);
  const [errorDeArchivo, setErrorDeArchivo] = useState<string | null>(null);
  const [enCurso, setEnCurso] = useState<'revisando' | 'cargando' | null>(null);
  const [creadas, setCreadas] = useState<number | null>(null);
  // Elegir el archivo antes de que React tome la pantalla no lo guarda en el estado.
  const listo = useFormularioListo();

  async function revisar() {
    if (!archivo) {
      setErrorDeArchivo('Elija un archivo Excel (.xlsx) o CSV (.csv).');
      return;
    }
    setEnCurso('revisando');
    setRevision(null);
    setErrorDeArchivo(null);
    const resultado = await revisarArchivoDeUnidades({ archivo });
    setEnCurso(null);
    if (resultado.ok) setRevision(resultado.datos);
    else setErrorDeArchivo(resultado.error.campos?.archivo?.[0] ?? resultado.error.mensaje);
  }

  async function cargar() {
    if (!archivo) return;
    setEnCurso('cargando');
    const resultado = await cargarArchivoDeUnidades({ archivo });
    setEnCurso(null);
    if (resultado.ok) {
      setCreadas(resultado.datos.creadas);
      toast.success(textoDeCarga(resultado.datos.creadas));
    } else {
      toast.error(resultado.error.mensaje);
    }
  }

  if (creadas !== null) {
    return (
      <div className="space-y-4">
        <p role="status">{textoDeCarga(creadas)}</p>
        <Button asChild>
          <Link href="/administracion/unidades">Ver unidades</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="max-w-xl space-y-4">
        <Field data-invalid={Boolean(errorDeArchivo)}>
          <FieldLabel htmlFor="archivo-de-unidades">Archivo</FieldLabel>
          <Input
            id="archivo-de-unidades"
            type="file"
            accept=".xlsx,.csv"
            aria-invalid={Boolean(errorDeArchivo)}
            onChange={(evento) => {
              setArchivo(evento.target.files?.[0] ?? null);
              setRevision(null);
              setErrorDeArchivo(null);
            }}
          />
          <FieldDescription>
            Excel (.xlsx) o CSV (.csv) en UTF-8, de hasta 1 MB. La primera fila lleva los nombres de
            las columnas: código, nombre, tipo, código superior y región.
          </FieldDescription>
          {errorDeArchivo && <FieldError errors={[{ message: errorDeArchivo }]} />}
        </Field>
        <Button
          type="button"
          onClick={() => void revisar()}
          disabled={enCurso !== null || !listo}
          aria-busy={enCurso === 'revisando'}
        >
          {enCurso === 'revisando' ? 'Revisando…' : 'Revisar archivo'}
        </Button>
      </div>

      {revision && (
        <section aria-labelledby="vista-previa" className="space-y-4">
          <h2 id="vista-previa" className="text-lg font-semibold">
            Vista previa
          </h2>
          <p>
            {cantidad(revision.filas.length, 'fila', 'filas')}:{' '}
            {cantidad(revision.validas, 'lista', 'listas')} para cargar y{' '}
            {formatearEntero(revision.conErrores)} con errores.
            {revision.conErrores > 0 &&
              ' Corrija el archivo y revíselo de nuevo: la carga se hace solo sin errores.'}
          </p>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fila</TableHead>
                  <TableHead>Código</TableHead>
                  <TableHead>Nombre</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Código superior</TableHead>
                  <TableHead>Región</TableHead>
                  <TableHead>Resultado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {revision.filas.map((fila) => (
                  <TableRow key={fila.fila}>
                    <TableCell>{fila.fila}</TableCell>
                    <TableCell>{fila.codigo}</TableCell>
                    <TableCell>{fila.nombre}</TableCell>
                    <TableCell>
                      {fila.tipoDeUnidad ? NOMBRES_DE_TIPO[fila.tipoDeUnidad] : fila.tipo}
                    </TableCell>
                    <TableCell>{fila.codigoSuperior}</TableCell>
                    <TableCell>
                      {/* Solo la dirección regional lleva región; las demás toman la de su superior. */}
                      {fila.tipoDeUnidad === 'DIRECCION_REGIONAL'
                        ? (nombreDeRegion(fila.regionCodigo) ?? fila.region)
                        : '—'}
                    </TableCell>
                    <TableCell>
                      {fila.errores.length === 0 ? (
                        <EtiquetaEstado etiqueta="Lista para cargar" tono="exito" />
                      ) : (
                        <ul className="list-disc space-y-1 pl-4 text-sm text-destructive">
                          {fila.errores.map((error) => (
                            <li key={error}>{error}</li>
                          ))}
                        </ul>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {revision.conErrores === 0 && (
            <Button
              type="button"
              onClick={() => void cargar()}
              disabled={enCurso !== null}
              aria-busy={enCurso === 'cargando'}
            >
              {enCurso === 'cargando'
                ? 'Cargando…'
                : `Cargar ${cantidad(revision.validas, 'unidad', 'unidades')}`}
            </Button>
          )}
        </section>
      )}
    </div>
  );
}

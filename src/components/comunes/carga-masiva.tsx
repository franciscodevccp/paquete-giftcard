'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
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
import type { ResultadoDeAccion } from '@/server/errores';

/** Resultado de revisar el archivo: cada fila con sus errores. */
export type RevisionDeArchivo<F> = {
  filas: (F & { fila: number; errores: string[] })[];
  validas: number;
  conErrores: number;
};

/** Columna de la vista previa. La de la fila y la del resultado las agrega el componente. */
export type ColumnaDeVistaPrevia<F> = { titulo: string; celda: (fila: F) => ReactNode };

type Propiedades<F> = {
  /** Identificador del campo del archivo. */
  idDelCampo: string;
  /** Formato esperado, debajo del campo. */
  descripcion: ReactNode;
  revisar: (entrada: { archivo: File }) => Promise<ResultadoDeAccion<RevisionDeArchivo<F>>>;
  /** Carga el archivo y devuelve cuántos registros creó. */
  cargar: (entrada: { archivo: File }) => Promise<ResultadoDeAccion<number>>;
  columnas: readonly ColumnaDeVistaPrevia<F>[];
  /** Cantidad con su sustantivo: «1 unidad», «2 unidades». */
  registros: (cantidad: number) => string;
  /** «Se cargaron 2 unidades.» */
  textoDeCarga: (cantidad: number) => string;
  /**
   * Enlace al terminar: «Ver unidades». Sin él, la pantalla ofrece «Cargar otro archivo» y muestra
   * lo cargado en la misma página, como los lotes de la carga de tarjetas.
   */
  destino?: { ruta: string; texto: string };
};

/** «1 fila», «2 filas». */
export function cantidad(numero: number, singular: string, plural: string): string {
  return `${formatearEntero(numero)} ${numero === 1 ? singular : plural}`;
}

/**
 * Carga masiva desde Excel o CSV (L.5): primero se revisa el archivo y se muestra cada fila con sus
 * errores; la carga se confirma solo si ninguna fila tiene errores, y entonces se guardan todas.
 */
export function CargaMasiva<F>({
  idDelCampo,
  descripcion,
  revisar,
  cargar,
  columnas,
  registros,
  textoDeCarga,
  destino,
}: Propiedades<F>) {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [revision, setRevision] = useState<RevisionDeArchivo<F> | null>(null);
  const [errorDeArchivo, setErrorDeArchivo] = useState<string | null>(null);
  const [enCurso, setEnCurso] = useState<'revisando' | 'cargando' | null>(null);
  const [cargados, setCargados] = useState<number | null>(null);
  // Elegir el archivo antes de que React tome la pantalla no lo guarda en el estado.
  const listo = useFormularioListo();
  const router = useRouter();

  async function revisarArchivo() {
    if (!archivo) {
      setErrorDeArchivo('Elija un archivo Excel (.xlsx) o CSV (.csv).');
      return;
    }
    setEnCurso('revisando');
    setRevision(null);
    setErrorDeArchivo(null);
    const resultado = await revisar({ archivo });
    setEnCurso(null);
    if (resultado.ok) setRevision(resultado.datos);
    else setErrorDeArchivo(resultado.error.campos?.archivo?.[0] ?? resultado.error.mensaje);
  }

  async function cargarArchivo() {
    if (!archivo) return;
    setEnCurso('cargando');
    const resultado = await cargar({ archivo });
    setEnCurso(null);
    if (resultado.ok) {
      setCargados(resultado.datos);
      toast.success(textoDeCarga(resultado.datos));
      // Sin destino, lo cargado se muestra en la misma página: la página vuelve a leer sus datos
      // para que aparezca sin recargarla. Con destino no hace falta.
      if (!destino) router.refresh();
    } else {
      toast.error(resultado.error.mensaje);
    }
  }

  if (cargados !== null) {
    return (
      <div className="space-y-4">
        <p role="status">{textoDeCarga(cargados)}</p>
        {destino ? (
          <Button asChild>
            <Link href={destino.ruta}>{destino.texto}</Link>
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setArchivo(null);
              setRevision(null);
              setCargados(null);
            }}
          >
            Cargar otro archivo
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="max-w-xl space-y-4">
        <Field data-invalid={Boolean(errorDeArchivo)}>
          <FieldLabel htmlFor={idDelCampo}>Archivo</FieldLabel>
          <Input
            id={idDelCampo}
            type="file"
            accept=".xlsx,.csv"
            aria-invalid={Boolean(errorDeArchivo)}
            onChange={(evento) => {
              setArchivo(evento.target.files?.[0] ?? null);
              setRevision(null);
              setErrorDeArchivo(null);
            }}
          />
          <FieldDescription>{descripcion}</FieldDescription>
          {errorDeArchivo && <FieldError errors={[{ message: errorDeArchivo }]} />}
        </Field>
        <Button
          type="button"
          onClick={() => void revisarArchivo()}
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
                  {columnas.map((columna) => (
                    <TableHead key={columna.titulo}>{columna.titulo}</TableHead>
                  ))}
                  <TableHead>Resultado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {revision.filas.map((fila) => (
                  <TableRow key={fila.fila}>
                    <TableCell>{fila.fila}</TableCell>
                    {columnas.map((columna) => (
                      <TableCell key={columna.titulo}>{columna.celda(fila)}</TableCell>
                    ))}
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
              onClick={() => void cargarArchivo()}
              disabled={enCurso !== null}
              aria-busy={enCurso === 'cargando'}
            >
              {enCurso === 'cargando' ? 'Cargando…' : `Cargar ${registros(revision.validas)}`}
            </Button>
          )}
        </section>
      )}
    </div>
  );
}

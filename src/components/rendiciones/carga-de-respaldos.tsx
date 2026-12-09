'use client';

import { Camera, FileText, FileUp, RotateCw, Smartphone } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useFormularioListo } from '@/hooks/use-formulario-listo';
import {
  ARCHIVOS_ACEPTADOS,
  esFotoElegida,
  FOTOS_ACEPTADAS,
  giroSiguiente,
  NOMBRES_DEL_ORIGEN_DE_CARGA,
  problemaDelArchivoElegido,
  type GiroElegido,
} from '@/lib/documentos';
import { cn } from '@/lib/utils';
import type { CargaDeRespaldos } from '@/server/consultas/respaldos';
import type { ErrorDeRespuesta, ResultadoDeAccion } from '@/server/errores';

type Origen = keyof typeof NOMBRES_DEL_ORIGEN_DE_CARGA;

/** Un archivo elegido que todavía no se envía. */
type Pendiente = {
  clave: string;
  archivo: File;
  origen: Origen;
  /** Dirección local de la foto, para revisarla antes de enviarla; null en un PDF. */
  vista: string | null;
  giro: GiroElegido;
  tipoDocumentalId: string;
  /** Lo que impide enviarlo, revisado en el navegador: se descarta y se elige otro. */
  problema: string | null;
  /** El rechazo del último envío, o lo que falta elegir: se corrige y se vuelve a guardar. */
  rechazo: string | null;
};

/** La vista de la foto con su giro: clases fijas, para que Tailwind las genere. */
const GIRO_DE_LA_VISTA: Record<GiroElegido, string> = {
  '0': 'rotate-0',
  '90': 'rotate-90',
  '180': 'rotate-180',
  '270': 'rotate-270',
};

const FALTA_EL_TIPO = 'Elija el tipo de documento.';

function mensajeDelRechazo(error: ErrorDeRespuesta): string {
  const delCampo = error.campos ? Object.values(error.campos).flat()[0] : undefined;
  if (delCampo) return delCampo;
  return error.tipo === 'ERROR_INTERNO'
    ? `${error.mensaje} Código: ${error.codigo}.`
    : error.mensaje;
}

/**
 * Envía un archivo a `POST /api/documentos` (T4.1), que comprueba sesión, permiso, alcance y
 * contenido, y devuelve el rechazo para mostrarlo junto al archivo, o null si quedó adjunto.
 */
async function enviar(pendiente: Pendiente, carga: CargaDeRespaldos): Promise<string | null> {
  const formulario = new FormData();
  formulario.set('archivo', pendiente.archivo);
  formulario.set('vinculo', carga.vinculo);
  formulario.set('vinculoId', carga.vinculoId);
  formulario.set('tipoDocumentalId', pendiente.tipoDocumentalId);
  formulario.set('origen', pendiente.origen);
  formulario.set('giro', pendiente.giro);
  let respuesta: Response;
  try {
    respuesta = await fetch('/api/documentos', { method: 'POST', body: formulario });
  } catch {
    return 'No se pudo enviar el archivo: revise su conexión e intente de nuevo.';
  }
  if (!respuesta.headers.get('content-type')?.includes('application/json')) {
    // Un rechazo que no viene de la plataforma, como el límite de tamaño del servidor web.
    return respuesta.status === 413
      ? 'El archivo pesa más de lo que admite la plataforma. Elija uno más liviano.'
      : 'No se pudo guardar el archivo. Intente de nuevo.';
  }
  const resultado = (await respuesta.json()) as ResultadoDeAccion<{ id: string }>;
  return resultado.ok ? null : mensajeDelRechazo(resultado.error);
}

/**
 * Carga de respaldos de un gasto o de la rendición (E.4, E.5, O.5). «Tomar foto» abre la cámara
 * trasera en el teléfono; «Adjuntar archivo» elige fotos o PDF del equipo, varios a la vez; y en un
 * computador, «Continuar en el teléfono» muestra el código QR que abre esta misma pantalla en el
 * teléfono. Antes de guardar, la persona revisa cada foto, la gira o la repite, y elige su tipo de
 * documento. El navegador revisa el tipo y el tamaño, y el servidor lo comprueba igual.
 */
export function CargaDeRespaldos({
  carga,
  codigoQr,
}: {
  carga: CargaDeRespaldos;
  /** El código QR de la dirección de esta pantalla, dibujado en el servidor. */
  codigoQr: ReactNode;
}) {
  const router = useRouter();
  const listo = useFormularioListo();
  const id = useId();
  const camara = useRef<HTMLInputElement>(null);
  const selector = useRef<HTMLInputElement>(null);
  const siguiente = useRef(0);
  const vistas = useRef(new Set<string>());
  const [pendientes, setPendientes] = useState<Pendiente[]>([]);
  const [enviando, setEnviando] = useState(false);

  // Las fotos locales se liberan al salir de la pantalla.
  useEffect(() => {
    const abiertas = vistas.current;
    return () => {
      for (const vista of abiertas) URL.revokeObjectURL(vista);
    };
  }, []);

  const destino = carga.vinculo === 'GASTO' ? 'este gasto' : 'esta rendición';

  function agregar(lista: FileList | null, origen: Origen) {
    const archivos = Array.from(lista ?? []);
    if (archivos.length === 0) return;
    const nuevos = archivos.map((archivo): Pendiente => {
      const problema = problemaDelArchivoElegido(archivo, carga.tamanoMaximoMb);
      const vista =
        problema === null && esFotoElegida(archivo) ? URL.createObjectURL(archivo) : null;
      if (vista) vistas.current.add(vista);
      siguiente.current += 1;
      return {
        clave: `${siguiente.current}`,
        archivo,
        origen,
        vista,
        giro: '0',
        tipoDocumentalId: carga.tipoPorOmision ?? '',
        problema,
        rechazo: null,
      };
    });
    setPendientes((actuales) => [...actuales, ...nuevos]);
  }

  function cambiar(clave: string, cambios: Partial<Pendiente>) {
    setPendientes((actuales) =>
      actuales.map((pendiente) =>
        pendiente.clave === clave ? { ...pendiente, ...cambios } : pendiente,
      ),
    );
  }

  function quitar(pendiente: Pendiente) {
    if (pendiente.vista) {
      URL.revokeObjectURL(pendiente.vista);
      vistas.current.delete(pendiente.vista);
    }
    setPendientes((actuales) => actuales.filter((otro) => otro.clave !== pendiente.clave));
  }

  async function guardar() {
    const porEnviar = pendientes.filter((pendiente) => pendiente.problema === null);
    if (porEnviar.length === 0) return;
    setEnviando(true);
    const guardados: string[] = [];
    let rechazados = 0;
    // De a uno, para que cada archivo reciba su respuesta y la conexión del teléfono no se sature.
    for (const pendiente of porEnviar) {
      const rechazo = pendiente.tipoDocumentalId ? await enviar(pendiente, carga) : FALTA_EL_TIPO;
      if (rechazo === null) {
        guardados.push(pendiente.archivo.name);
        quitar(pendiente);
      } else {
        rechazados += 1;
        cambiar(pendiente.clave, { rechazo });
      }
    }
    setEnviando(false);
    if (guardados.length > 0) {
      toast.success(
        guardados.length === 1
          ? `Se adjuntó el respaldo «${guardados[0]}».`
          : `Se adjuntaron ${guardados.length} respaldos.`,
      );
      router.refresh();
    }
    if (rechazados > 0) {
      toast.error(
        rechazados === 1
          ? 'Un archivo no se adjuntó: revise su mensaje.'
          : `${rechazados} archivos no se adjuntaron: revise sus mensajes.`,
      );
    }
  }

  const validos = pendientes.filter((pendiente) => pendiente.problema === null).length;
  const bloqueado = !listo || enviando;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          className="hidden pointer-coarse:inline-flex"
          disabled={bloqueado}
          onClick={() => camara.current?.click()}
        >
          <Camera aria-hidden />
          Tomar foto
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={bloqueado}
          onClick={() => selector.current?.click()}
        >
          <FileUp aria-hidden />
          Adjuntar archivo
        </Button>
        <Dialog>
          <DialogTrigger asChild>
            <Button
              type="button"
              variant="outline"
              className="hidden pointer-fine:inline-flex"
              disabled={bloqueado}
            >
              <Smartphone aria-hidden />
              Continuar en el teléfono
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Continuar en el teléfono</DialogTitle>
              <DialogDescription>
                Escanee el código con la cámara del teléfono: se abre {destino} en la plataforma.
                Ingrese con su cuenta si se lo pide y tome la foto ahí. Al terminar, pulse «Listo»
                para ver aquí lo que adjuntó.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col items-center gap-3">
              {codigoQr}
              <p className="max-w-full text-center text-sm text-muted-foreground [overflow-wrap:anywhere]">
                {carga.direccionEnElTelefono}
              </p>
            </div>
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" onClick={() => router.refresh()}>
                  Listo
                </Button>
              </DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
      <p className="text-sm text-muted-foreground">
        Fotos JPEG, PNG o WebP, o archivos PDF, de hasta {carga.tamanoMaximoMb} MB cada uno.
      </p>
      <input
        ref={camara}
        type="file"
        accept={FOTOS_ACEPTADAS}
        capture="environment"
        hidden
        aria-label="Foto de la cámara"
        onChange={(evento) => {
          agregar(evento.currentTarget.files, 'CAMARA');
          evento.currentTarget.value = '';
        }}
      />
      <input
        ref={selector}
        type="file"
        accept={ARCHIVOS_ACEPTADOS}
        multiple
        hidden
        aria-label="Archivos del equipo"
        onChange={(evento) => {
          agregar(evento.currentTarget.files, 'CARGA');
          evento.currentTarget.value = '';
        }}
      />

      {pendientes.length > 0 && (
        <section aria-label="Archivos por adjuntar" className="space-y-3">
          <ul className="space-y-3">
            {pendientes.map((pendiente) => {
              const nombre = pendiente.archivo.name;
              const idDelTipo = `${id}-tipo-${pendiente.clave}`;
              const aviso = pendiente.problema ?? pendiente.rechazo;
              return (
                <li
                  key={pendiente.clave}
                  aria-label={nombre}
                  className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row"
                >
                  <div className="flex size-32 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
                    {pendiente.vista ? (
                      // La foto local, antes de enviarla: next/image no sirve para una dirección
                      // `blob:` que solo existe en este navegador.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={pendiente.vista}
                        alt={`Foto por adjuntar: ${nombre}`}
                        className={cn(
                          'size-full object-contain transition-transform',
                          GIRO_DE_LA_VISTA[pendiente.giro],
                        )}
                      />
                    ) : (
                      <FileText className="size-10 text-muted-foreground" aria-hidden />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <p className="text-sm font-medium [overflow-wrap:anywhere]">{nombre}</p>
                    <p className="text-xs text-muted-foreground">
                      {NOMBRES_DEL_ORIGEN_DE_CARGA[pendiente.origen]}
                    </p>
                    {aviso && (
                      <p role="alert" className="text-sm text-destructive">
                        {aviso}
                      </p>
                    )}
                    {pendiente.problema === null && (
                      <Field>
                        <FieldLabel htmlFor={idDelTipo}>Tipo de documento</FieldLabel>
                        <Select
                          value={pendiente.tipoDocumentalId}
                          onValueChange={(valor) =>
                            cambiar(pendiente.clave, {
                              tipoDocumentalId: valor,
                              rechazo:
                                pendiente.rechazo === FALTA_EL_TIPO ? null : pendiente.rechazo,
                            })
                          }
                          disabled={enviando}
                        >
                          <SelectTrigger id={idDelTipo} className="w-full sm:w-64">
                            <SelectValue placeholder="Seleccione" />
                          </SelectTrigger>
                          <SelectContent>
                            {carga.tipos.map((tipo) => (
                              <SelectItem key={tipo.valor} value={tipo.valor}>
                                {tipo.etiqueta}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </Field>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {pendiente.vista && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={enviando}
                          aria-label={`Girar ${nombre}`}
                          onClick={() =>
                            cambiar(pendiente.clave, { giro: giroSiguiente(pendiente.giro) })
                          }
                        >
                          <RotateCw aria-hidden />
                          Girar
                        </Button>
                      )}
                      {pendiente.origen === 'CAMARA' && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={enviando}
                          aria-label={`Repetir ${nombre}`}
                          onClick={() => {
                            quitar(pendiente);
                            camara.current?.click();
                          }}
                        >
                          <Camera aria-hidden />
                          Repetir
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={enviando}
                        aria-label={`Descartar ${nombre}`}
                        onClick={() => quitar(pendiente)}
                      >
                        Descartar
                      </Button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <Button
            type="button"
            disabled={bloqueado || validos === 0}
            aria-busy={enviando}
            onClick={() => void guardar()}
          >
            {enviando
              ? 'Guardando…'
              : validos > 1
                ? `Guardar ${validos} respaldos`
                : 'Guardar respaldo'}
          </Button>
        </section>
      )}
    </div>
  );
}

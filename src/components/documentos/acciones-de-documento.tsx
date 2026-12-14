'use client';

import { Download, Eye, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import type { VistaDeDocumento } from '@/lib/repositorio-de-documentos';

/** Lo que muestran la vista previa y la descarga de un documento. */
export type DocumentoParaVer = {
  id: string;
  nombre: string;
  tipo: string;
  formato: string;
  vista: VistaDeDocumento;
  /** Tamaño ya formateado: «4,2 MB». */
  tamano: string;
  sha256: string;
  /** «Cargado por … el …» o «Emitido por … el …», ya formateado. */
  origen: string;
  puedeDescargar: boolean;
};

const direccionDe = (id: string, vista: boolean) => `/api/documentos/${id}${vista ? '?vista' : ''}`;

/** Nombre del archivo que propone el servidor en `Content-Disposition`. */
function nombreDelArchivo(respuesta: Response, porOmision: string): string {
  const disposicion = respuesta.headers.get('content-disposition') ?? '';
  return /filename="([^"]+)"/.exec(disposicion)?.[1] ?? porOmision;
}

/**
 * Descarga el documento por la ruta de T4.1, que comprueba el permiso, el alcance y la huella, y
 * deja su evento (RN-103). Si el servidor lo rechaza, muestra su mensaje y su código de referencia.
 */
async function descargar(documento: DocumentoParaVer): Promise<void> {
  try {
    const respuesta = await fetch(direccionDe(documento.id, false), { cache: 'no-store' });
    if (!respuesta.ok) {
      const [mensaje = '', ...resto] = (await respuesta.text()).trim().split('\n');
      toast.error(mensaje || 'No se pudo descargar el documento. Intente de nuevo.', {
        description: resto.join(' ') || undefined,
      });
      return;
    }
    const enlace = document.createElement('a');
    enlace.href = URL.createObjectURL(await respuesta.blob());
    enlace.download = nombreDelArchivo(respuesta, documento.nombre);
    document.body.append(enlace);
    enlace.click();
    enlace.remove();
    // Algunos navegadores leen el archivo después del clic: la dirección dura un minuto.
    setTimeout(() => URL.revokeObjectURL(enlace.href), 60_000);
    toast.success(`Se descargó «${documento.nombre}».`);
  } catch {
    toast.error('No se pudo descargar el documento: revise su conexión e intente de nuevo.');
  }
}

function BotonDescargar({ documento }: { documento: DocumentoParaVer }) {
  const [descargando, setDescargando] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      className="min-h-11 sm:min-h-9"
      disabled={descargando}
      aria-label={`Descargar ${documento.nombre}`}
      onClick={() => {
        setDescargando(true);
        void descargar(documento).finally(() => setDescargando(false));
      }}
    >
      <Download aria-hidden />
      {descargando ? 'Descargando…' : 'Descargar'}
    </Button>
  );
}

/**
 * «Vista previa» de una imagen o un PDF: lo muestra dentro de la página con la ruta de T4.1
 * (`?vista`), que exige `documentos.ver` y deja su evento, y ofrece abrirlo en otra pestaña, porque
 * algunos teléfonos no muestran un PDF dentro de una página.
 */
function VistaPrevia({
  documento,
  vista,
}: {
  documento: DocumentoParaVer;
  vista: Exclude<VistaDeDocumento, null>;
}) {
  const [abierto, setAbierto] = useState(false);
  const direccion = direccionDe(documento.id, true);

  return (
    <Dialog open={abierto} onOpenChange={setAbierto}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 sm:min-h-9"
          aria-label={`Vista previa de ${documento.nombre}`}
        >
          <Eye aria-hidden />
          Vista previa
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-h-[95dvh] overflow-y-auto outline-none sm:max-w-3xl"
        // El foco va al diálogo y no al PDF: el visor del navegador se quedaría con el teclado, y
        // «Escape» ya no cerraría el diálogo (T4.3).
        onOpenAutoFocus={(evento) => {
          evento.preventDefault();
          if (evento.currentTarget instanceof HTMLElement) evento.currentTarget.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle className="pr-6 [overflow-wrap:anywhere]">{documento.nombre}</DialogTitle>
          <DialogDescription>
            {documento.tipo} · {documento.formato} · {documento.tamano}
          </DialogDescription>
        </DialogHeader>
        {/* Se pide solo con el diálogo abierto: cada vista previa deja su evento en la bitácora. */}
        {abierto &&
          (vista === 'IMAGEN' ? (
            // La imagen sale de la ruta del documento, con la sesión y su evento: el optimizador de
            // imágenes de Next.js la pediría sin la sesión de la persona y la guardaría en su caché.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={direccion}
              alt={`Vista previa de ${documento.nombre}`}
              className="mx-auto max-h-[60dvh] w-auto max-w-full rounded-md border bg-muted object-contain"
            />
          ) : (
            <div className="space-y-2">
              <iframe
                src={direccion}
                title={`Vista previa de ${documento.nombre}`}
                className="h-[60dvh] w-full rounded-md border"
              />
              <p className="text-sm text-muted-foreground">
                Si el PDF no se ve en el teléfono, use «Abrir en otra pestaña».
              </p>
            </div>
          ))}
        <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Origen</dt>
          <dd className="min-w-0 [overflow-wrap:anywhere]">{documento.origen}</dd>
          <dt className="text-muted-foreground">Huella SHA-256</dt>
          <dd className="min-w-0 font-mono text-xs break-all">{documento.sha256}</dd>
        </dl>
        <DialogFooter className="gap-2">
          <Button asChild variant="outline" className="min-h-11 sm:min-h-9">
            <a href={direccion} target="_blank" rel="noopener">
              <ExternalLink aria-hidden />
              Abrir en otra pestaña
            </a>
          </Button>
          {documento.puedeDescargar && <BotonDescargar documento={documento} />}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * «Vista previa» y «Descargar» de un documento (T8.1: I.5, I.6; E.6). Es la pieza común del
 * repositorio, de las pestañas «Documentos» y de los respaldos de la rendición y de cada gasto
 * (T4.3). Un archivo de carga no se muestra en la página: se descarga. «Descargar» se ofrece solo a
 * quien puede descargarlo.
 */
export function AccionesDeDocumento({ documento }: { documento: DocumentoParaVer }) {
  if (documento.vista === null && !documento.puedeDescargar) {
    return <span className="text-muted-foreground">—</span>;
  }
  return (
    <div className="flex flex-wrap gap-2">
      {documento.vista !== null && <VistaPrevia documento={documento} vista={documento.vista} />}
      {documento.puedeDescargar && <BotonDescargar documento={documento} />}
    </div>
  );
}

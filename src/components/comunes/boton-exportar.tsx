'use client';

import { Download } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';

/** Nombre del archivo que propone el servidor en `Content-Disposition`. */
function nombreDelArchivo(respuesta: Response): string {
  const disposicion = respuesta.headers.get('content-disposition') ?? '';
  return /filename="([^"]+)"/.exec(disposicion)?.[1] ?? 'exportacion.xlsx';
}

/**
 * «Exportar a Excel» (RN-127): descarga lo que muestran los filtros de la pantalla. Si el servidor
 * rechaza la exportación (sin permiso, demasiadas filas o demasiadas exportaciones seguidas), muestra
 * su mensaje con el código de referencia. Con `motivoDeshabilitado`, el botón queda desactivado y se
 * explica por qué. Con otro `texto`, descarga otro archivo, como «Descargar plantilla» o un
 * documento en PDF, con su `mensajeDeExito`.
 */
export function BotonExportar({
  href,
  motivoDeshabilitado,
  texto = 'Exportar a Excel',
  textoEnCurso = 'Exportando…',
  mensajeDeExito = 'Se descargó el archivo de Excel.',
  idDelMotivo,
}: {
  href: string;
  motivoDeshabilitado: string | null;
  texto?: string;
  textoEnCurso?: string;
  mensajeDeExito?: string;
  /**
   * El `id` del texto con el motivo, cuando lo muestra otro componente, como los dos botones de un
   * reporte, que dicen una sola vez el motivo que comparten. Sin él, el botón lo muestra debajo.
   */
  idDelMotivo?: string;
}) {
  const [exportando, setExportando] = useState(false);

  async function exportar() {
    setExportando(true);
    try {
      const respuesta = await fetch(href, { cache: 'no-store' });
      if (!respuesta.ok) {
        const [mensaje = '', ...resto] = (await respuesta.text()).trim().split('\n');
        toast.error(mensaje || 'No se pudo descargar el archivo. Intente de nuevo.', {
          description: resto.join(' ') || undefined,
        });
        return;
      }
      const enlace = document.createElement('a');
      enlace.href = URL.createObjectURL(await respuesta.blob());
      enlace.download = nombreDelArchivo(respuesta);
      document.body.append(enlace);
      enlace.click();
      enlace.remove();
      // Algunos navegadores leen el archivo después del clic: la dirección dura un minuto.
      setTimeout(() => URL.revokeObjectURL(enlace.href), 60_000);
      toast.success(mensajeDeExito);
    } catch {
      toast.error('No se pudo descargar el archivo: revise su conexión e intente de nuevo.');
    } finally {
      setExportando(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <Button
        type="button"
        variant="outline"
        disabled={motivoDeshabilitado !== null || exportando}
        aria-describedby={
          motivoDeshabilitado ? (idDelMotivo ?? 'motivo-de-exportacion') : undefined
        }
        onClick={() => void exportar()}
      >
        <Download aria-hidden />
        {exportando ? textoEnCurso : texto}
      </Button>
      {motivoDeshabilitado && idDelMotivo === undefined && (
        <p
          id="motivo-de-exportacion"
          className="max-w-xs text-xs text-muted-foreground sm:text-right"
        >
          {motivoDeshabilitado}
        </p>
      )}
    </div>
  );
}

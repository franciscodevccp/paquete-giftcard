'use client';

import { Paperclip } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { useFormularioListo } from '@/hooks/use-formulario-listo';
import { ARCHIVOS_ACEPTADOS, problemaDelArchivoElegido } from '@/lib/documentos';

import { enviarAdjunto } from './enviar-adjunto';

/**
 * «Adjuntar archivos» en el detalle del ticket (K.4): elige imágenes o PDF del equipo, varios a la
 * vez, y los envía uno tras otro. El navegador revisa el tipo y el tamaño, y el servidor lo comprueba
 * igual. Cada archivo rechazado se avisa con su motivo, y la pantalla se vuelve a leer al terminar.
 */
export function AdjuntarArchivos({
  ticketId,
  tamanoMaximoMb,
}: {
  ticketId: string;
  tamanoMaximoMb: number;
}) {
  const router = useRouter();
  const listo = useFormularioListo();
  const selector = useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = useState(false);

  async function adjuntar(archivos: File[]) {
    setEnviando(true);
    let adjuntados = 0;
    try {
      for (const archivo of archivos) {
        const rechazo =
          problemaDelArchivoElegido(archivo, tamanoMaximoMb) ??
          (await enviarAdjunto(archivo, ticketId));
        if (rechazo) toast.error(`No se adjuntó «${archivo.name}». ${rechazo}`);
        else adjuntados += 1;
      }
    } finally {
      setEnviando(false);
    }
    if (adjuntados > 0) {
      toast.success(
        adjuntados === 1 ? 'Se adjuntó 1 archivo.' : `Se adjuntaron ${adjuntados} archivos.`,
      );
      router.refresh();
    }
  }

  return (
    <>
      <input
        ref={selector}
        type="file"
        multiple
        accept={ARCHIVOS_ACEPTADOS}
        hidden
        aria-label="Archivos para adjuntar"
        onChange={(evento) => {
          const archivos = [...(evento.target.files ?? [])];
          // Se vacía para que el mismo archivo se pueda elegir otra vez.
          evento.target.value = '';
          if (archivos.length > 0) void adjuntar(archivos);
        }}
      />
      <Button
        type="button"
        variant="outline"
        disabled={!listo || enviando}
        onClick={() => selector.current?.click()}
      >
        <Paperclip aria-hidden />
        {enviando ? 'Adjuntando…' : 'Adjuntar archivos'}
      </Button>
    </>
  );
}

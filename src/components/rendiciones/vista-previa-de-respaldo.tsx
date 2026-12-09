'use client';

import { Eye } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';

/**
 * «Vista previa» de un respaldo (E.6): la foto o el PDF dentro de la página, servidos por
 * `GET /api/documentos/<id>?vista`, que comprueba permiso, alcance y huella, y deja el evento
 * (RN-103). El archivo se pide recién al abrir el diálogo, así que cada vista queda una vez en la
 * bitácora.
 */
export function VistaPreviaDeRespaldo({
  respaldo,
}: {
  respaldo: { id: string; nombre: string; vista: 'IMAGEN' | 'PDF' };
}) {
  const direccion = `/api/documentos/${respaldo.id}?vista`;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={`Vista previa de ${respaldo.nombre}`}
        >
          <Eye aria-hidden />
          Vista previa
        </Button>
      </DialogTrigger>
      <DialogContent
        className="outline-none sm:max-w-3xl"
        // El foco va al diálogo y no al PDF: el visor del navegador se quedaría con el teclado, y
        // «Escape» ya no cerraría el diálogo.
        onOpenAutoFocus={(evento) => {
          evento.preventDefault();
          if (evento.currentTarget instanceof HTMLElement) evento.currentTarget.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle className="[overflow-wrap:anywhere]">{respaldo.nombre}</DialogTitle>
          <DialogDescription>Vista previa del respaldo.</DialogDescription>
        </DialogHeader>
        {respaldo.vista === 'IMAGEN' ? (
          // La plataforma sirve la foto con permiso y bitácora: next/image la pediría sin la sesión
          // de quien la mira y la guardaría en su caché.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={direccion}
            alt={`Respaldo ${respaldo.nombre}`}
            className="max-h-[70vh] w-full rounded-md bg-muted object-contain"
          />
        ) : (
          <div className="space-y-2">
            <iframe
              src={direccion}
              title={`Respaldo ${respaldo.nombre}`}
              className="h-[70vh] w-full rounded-md border"
            />
            <p className="text-sm text-muted-foreground">
              Si el PDF no se ve en el teléfono,{' '}
              <a href={direccion} target="_blank" rel="noopener" className="underline">
                ábralo en otra pestaña
              </a>
              .
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

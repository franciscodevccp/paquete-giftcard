'use client';

import { useId, type FormEvent, type ReactNode } from 'react';

import { BotonEnviar, PrefijoDeCampos } from '@/components/comunes/formulario';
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

/**
 * Diálogo con un formulario propio, que se abre con un botón: «Crear proveedor» en el registro de
 * tarjetas o «Bloquear» en la ficha de una tarjeta. Los campos llevan un prefijo propio, para no
 * repetir los identificadores de otro formulario de la página. El envío no sigue a un formulario de
 * afuera: React propaga los eventos a través del portal del diálogo.
 */
export function DialogoConFormulario({
  boton,
  titulo,
  descripcion,
  abierto,
  cambiarApertura,
  enviar,
  enviando,
  textoEnviar,
  textoEnviando,
  destructiva = false,
  children,
}: {
  boton: string;
  titulo: string;
  descripcion: string;
  abierto: boolean;
  cambiarApertura: (abierto: boolean) => void;
  enviar: (evento: FormEvent<HTMLFormElement>) => Promise<void>;
  enviando: boolean;
  textoEnviar: string;
  textoEnviando?: string;
  /** Acción que no se puede deshacer: el botón de confirmar se muestra en rojo. */
  destructiva?: boolean;
  children: ReactNode;
}) {
  const prefijo = useId();
  return (
    <Dialog open={abierto} onOpenChange={cambiarApertura}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="min-h-11 sm:min-h-9">
          {boton}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>{descripcion}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(evento) => {
            evento.stopPropagation();
            void enviar(evento);
          }}
          noValidate
          className="space-y-4"
        >
          <PrefijoDeCampos prefijo={`${prefijo}-`}>{children}</PrefijoDeCampos>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={enviando}>
                Cancelar
              </Button>
            </DialogClose>
            <BotonEnviar
              enviando={enviando}
              textoEnviando={textoEnviando}
              variante={destructiva ? 'destructive' : 'default'}
            >
              {textoEnviar}
            </BotonEnviar>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

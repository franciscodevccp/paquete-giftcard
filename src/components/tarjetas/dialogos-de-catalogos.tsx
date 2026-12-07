'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

import {
  CAMPOS_DE_ORIGEN,
  CamposDeOrigen,
  ORIGEN_VACIO,
  type DatosDeOrigen,
} from '@/components/catalogos/formulario-de-origen';
import {
  CAMPOS_DE_PROVEEDOR,
  CamposDeProveedor,
  PROVEEDOR_VACIO,
  type DatosDeProveedor,
} from '@/components/catalogos/formulario-de-proveedor';
import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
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
import {
  esquemaDeOrigenNuevo,
  esquemaDeProveedorNuevo,
  etiquetaDeOrigen,
  etiquetaDeProveedor,
  type OrigenNuevo,
  type ProveedorNuevo,
} from '@/lib/catalogos-de-adquisicion';
import {
  crearOrigenDesdeElRegistro,
  crearProveedorDesdeElRegistro,
} from '@/server/acciones/tarjetas';

type Opcion = { valor: string; etiqueta: string };

/**
 * Diálogo con un formulario propio, que se abre desde el formulario de registro de tarjetas. El envío
 * no sigue al formulario de afuera: React propaga los eventos a través del portal del diálogo.
 */
function DialogoConFormulario({
  boton,
  titulo,
  descripcion,
  abierto,
  cambiarApertura,
  enviar,
  enviando,
  textoEnviar,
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
            <BotonEnviar enviando={enviando}>{textoEnviar}</BotonEnviar>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** «Crear proveedor» (C.4): lo deja en el catálogo y elegido en el formulario de registro. */
export function DialogoDeProveedor({ alCrear }: { alCrear: (opcion: Opcion) => void }) {
  const [abierto, setAbierto] = useState(false);
  const formulario = useForm<DatosDeProveedor, unknown, ProveedorNuevo>({
    resolver: zodResolver(esquemaDeProveedorNuevo),
    defaultValues: PROVEEDOR_VACIO,
  });
  const enviando = formulario.formState.isSubmitting;

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await crearProveedorDesdeElRegistro(datos);
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, CAMPOS_DE_PROVEEDOR);
      return;
    }
    toast.success('Se creó el proveedor y quedó elegido.');
    alCrear({ valor: resultado.datos.id, etiqueta: etiquetaDeProveedor(datos) });
    formulario.reset(PROVEEDOR_VACIO);
    setAbierto(false);
  });

  return (
    <DialogoConFormulario
      boton="Crear proveedor"
      titulo="Crear proveedor"
      descripcion="Queda en el catálogo de proveedores y elegido para esta tarjeta."
      abierto={abierto}
      cambiarApertura={(valor) => {
        if (enviando) return;
        setAbierto(valor);
        if (!valor) formulario.reset(PROVEEDOR_VACIO);
      }}
      enviar={enviar}
      enviando={enviando}
      textoEnviar="Crear proveedor"
    >
      <CamposDeProveedor control={formulario.control} />
    </DialogoConFormulario>
  );
}

/**
 * «Crear origen» (C.3): la orden de compra, el convenio o el proyecto, creado en el momento. Lo deja
 * en el catálogo y elegido en el formulario de registro.
 */
export function DialogoDeOrigen({
  proveedores,
  alCrear,
}: {
  proveedores: readonly Opcion[];
  alCrear: (opcion: Opcion) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const formulario = useForm<DatosDeOrigen, unknown, OrigenNuevo>({
    resolver: zodResolver(esquemaDeOrigenNuevo),
    defaultValues: ORIGEN_VACIO,
  });
  const enviando = formulario.formState.isSubmitting;

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await crearOrigenDesdeElRegistro(datos);
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, CAMPOS_DE_ORIGEN);
      return;
    }
    toast.success('Se creó el origen de la adquisición y quedó elegido.');
    alCrear({ valor: resultado.datos.id, etiqueta: etiquetaDeOrigen(datos) });
    formulario.reset(ORIGEN_VACIO);
    setAbierto(false);
  });

  return (
    <DialogoConFormulario
      boton="Crear origen"
      titulo="Crear origen de la adquisición"
      descripcion="La orden de compra, el convenio o el proyecto. Queda en el catálogo y elegido para esta tarjeta."
      abierto={abierto}
      cambiarApertura={(valor) => {
        if (enviando) return;
        setAbierto(valor);
        if (!valor) formulario.reset(ORIGEN_VACIO);
      }}
      enviar={enviar}
      enviando={enviando}
      textoEnviar="Crear origen"
    >
      <CamposDeOrigen control={formulario.control} proveedores={proveedores} />
    </DialogoConFormulario>
  );
}

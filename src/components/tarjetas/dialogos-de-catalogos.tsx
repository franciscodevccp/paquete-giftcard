'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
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
import { DialogoConFormulario } from '@/components/comunes/dialogo-con-formulario';
import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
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

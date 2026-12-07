'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm, type UseFormReturn } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { BotonEnviar, CampoTexto } from '@/components/comunes/formulario';
import { esquemaDeProveedorNuevo, type ProveedorNuevo } from '@/lib/catalogos-de-adquisicion';
import { formatearRut } from '@/lib/rut';
import { crearProveedor, editarProveedor } from '@/server/acciones/catalogos-de-adquisicion';

export type DatosDeProveedor = z.input<typeof esquemaDeProveedorNuevo>;
export type FormularioDeDatosDeProveedor = UseFormReturn<DatosDeProveedor, unknown, ProveedorNuevo>;

export const CAMPOS_DE_PROVEEDOR = ['rut', 'razonSocial', 'nombreFantasia'] as const;

export const PROVEEDOR_VACIO: DatosDeProveedor = { rut: '', razonSocial: '', nombreFantasia: '' };

/** Campos de un proveedor (C.4): los usan la administración y el diálogo del registro de tarjetas. */
export function CamposDeProveedor({
  control,
}: {
  control: FormularioDeDatosDeProveedor['control'];
}) {
  return (
    <>
      <CampoTexto
        control={control}
        nombre="rut"
        etiqueta="RUT"
        descripcion="Con su dígito verificador, por ejemplo 76.123.456-0."
      />
      <CampoTexto control={control} nombre="razonSocial" etiqueta="Razón social" />
      <CampoTexto
        control={control}
        nombre="nombreFantasia"
        etiqueta="Nombre de fantasía (opcional)"
      />
    </>
  );
}

type Registro = {
  id: string;
  version: number;
  rut: string;
  razonSocial: string;
  nombreFantasia: string | null;
};

/** Nuevo proveedor o edición de uno (C.4), en la administración de los catálogos. */
export function FormularioDeProveedor({ registro }: { registro?: Registro }) {
  const router = useRouter();
  const formulario = useForm<DatosDeProveedor, unknown, ProveedorNuevo>({
    resolver: zodResolver(esquemaDeProveedorNuevo),
    defaultValues: registro
      ? {
          rut: formatearRut(registro.rut),
          razonSocial: registro.razonSocial,
          nombreFantasia: registro.nombreFantasia ?? '',
        }
      : PROVEEDOR_VACIO,
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = registro
      ? await editarProveedor({ ...datos, id: registro.id, version: registro.version })
      : await crearProveedor(datos);
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, CAMPOS_DE_PROVEEDOR);
      return;
    }
    if (registro) {
      toast.success('Se guardaron los cambios.');
      router.refresh();
      return;
    }
    toast.success('Se creó el proveedor.');
    router.push('/administracion/catalogos/proveedores');
  });

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="max-w-xl space-y-4">
      <CamposDeProveedor control={formulario.control} />
      <BotonEnviar enviando={formulario.formState.isSubmitting}>
        {registro ? 'Guardar cambios' : 'Crear proveedor'}
      </BotonEnviar>
    </form>
  );
}

'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm, type UseFormReturn } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import {
  BotonEnviar,
  CampoAreaDeTexto,
  CampoSeleccion,
  CampoTexto,
} from '@/components/comunes/formulario';
import {
  esquemaDeOrigenNuevo,
  NOMBRES_DE_TIPO_DE_ORIGEN,
  TIPOS_DE_ORIGEN,
  type OrigenNuevo,
  type TipoDeOrigen,
} from '@/lib/catalogos-de-adquisicion';
import { aTextoDeDia } from '@/lib/tarjetas';
import {
  crearOrigenDeAdquisicion,
  editarOrigenDeAdquisicion,
} from '@/server/acciones/catalogos-de-adquisicion';

export type DatosDeOrigen = z.input<typeof esquemaDeOrigenNuevo>;
export type FormularioDeDatosDeOrigen = UseFormReturn<DatosDeOrigen, unknown, OrigenNuevo>;

export const CAMPOS_DE_ORIGEN = [
  'tipo',
  'numero',
  'descripcion',
  'fecha',
  'proveedorId',
  'montoTotal',
] as const;

export const ORIGEN_VACIO: DatosDeOrigen = {
  tipo: 'ORDEN_COMPRA',
  numero: '',
  descripcion: '',
  fecha: '',
  proveedorId: '',
  montoTotal: '',
};

type Opcion = { valor: string; etiqueta: string };

const OPCIONES_DE_TIPO: Opcion[] = TIPOS_DE_ORIGEN.map((tipo) => ({
  valor: tipo,
  etiqueta: NOMBRES_DE_TIPO_DE_ORIGEN[tipo],
}));

/**
 * Campos de un origen de adquisición (C.3): los usan la administración y el diálogo del registro de
 * tarjetas. El proveedor, la fecha y el monto total son opcionales.
 */
export function CamposDeOrigen({
  control,
  proveedores,
}: {
  control: FormularioDeDatosDeOrigen['control'];
  proveedores: readonly Opcion[];
}) {
  return (
    <>
      <CampoSeleccion control={control} nombre="tipo" etiqueta="Tipo" opciones={OPCIONES_DE_TIPO} />
      <CampoTexto
        control={control}
        nombre="numero"
        etiqueta="Número"
        descripcion="El de la orden de compra, el convenio o el proyecto, por ejemplo 4512-118-SE26."
      />
      <CampoSeleccion
        control={control}
        nombre="proveedorId"
        etiqueta="Proveedor (opcional)"
        opciones={proveedores}
        opcionVacia="Sin proveedor"
      />
      <CampoTexto control={control} nombre="fecha" etiqueta="Fecha (opcional)" tipo="date" />
      <CampoTexto
        control={control}
        nombre="montoTotal"
        etiqueta="Monto total (opcional)"
        descripcion="En pesos, sin decimales."
        modoDeEntrada="numeric"
      />
      <CampoAreaDeTexto
        control={control}
        nombre="descripcion"
        etiqueta="Descripción (opcional)"
        largoMaximo={300}
      />
    </>
  );
}

type Registro = {
  id: string;
  version: number;
  tipo: TipoDeOrigen;
  numero: string;
  descripcion: string | null;
  fecha: Date | null;
  montoTotal: number | null;
  proveedor: { id: string } | null;
};

/** Nuevo origen de adquisición o edición de uno (C.3), en la administración de los catálogos. */
export function FormularioDeOrigen({
  registro,
  proveedores,
}: {
  registro?: Registro;
  proveedores: readonly Opcion[];
}) {
  const router = useRouter();
  const formulario = useForm<DatosDeOrigen, unknown, OrigenNuevo>({
    resolver: zodResolver(esquemaDeOrigenNuevo),
    defaultValues: registro
      ? {
          tipo: registro.tipo,
          numero: registro.numero,
          descripcion: registro.descripcion ?? '',
          fecha: registro.fecha ? aTextoDeDia(registro.fecha) : '',
          proveedorId: registro.proveedor?.id ?? '',
          montoTotal: registro.montoTotal === null ? '' : String(registro.montoTotal),
        }
      : ORIGEN_VACIO,
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = registro
      ? await editarOrigenDeAdquisicion({ ...datos, id: registro.id, version: registro.version })
      : await crearOrigenDeAdquisicion(datos);
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, CAMPOS_DE_ORIGEN);
      return;
    }
    if (registro) {
      toast.success('Se guardaron los cambios.');
      router.refresh();
      return;
    }
    toast.success('Se creó el origen de adquisición.');
    router.push('/administracion/catalogos/origenes');
  });

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="max-w-xl space-y-4">
      <CamposDeOrigen control={formulario.control} proveedores={proveedores} />
      <BotonEnviar enviando={formulario.formState.isSubmitting}>
        {registro ? 'Guardar cambios' : 'Crear origen de adquisición'}
      </BotonEnviar>
    </form>
  );
}

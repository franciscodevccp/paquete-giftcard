'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { BotonEnviar, CampoTexto } from '@/components/comunes/formulario';
import { esquemaDeCuentaNueva, type CuentaNueva } from '@/lib/catalogos-de-adquisicion';
import {
  crearCuentaContable,
  editarCuentaContable,
} from '@/server/acciones/catalogos-de-adquisicion';

type Datos = z.input<typeof esquemaDeCuentaNueva>;

const CAMPOS = ['codigo', 'nombre'] as const;

type Registro = { id: string; version: number; codigo: string; nombre: string };

/** Nueva cuenta contable o edición de una (C.6). */
export function FormularioDeCuenta({ registro }: { registro?: Registro }) {
  const router = useRouter();
  const formulario = useForm<Datos, unknown, CuentaNueva>({
    resolver: zodResolver(esquemaDeCuentaNueva),
    defaultValues: registro
      ? { codigo: registro.codigo, nombre: registro.nombre }
      : { codigo: '', nombre: '' },
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = registro
      ? await editarCuentaContable({ ...datos, id: registro.id, version: registro.version })
      : await crearCuentaContable(datos);
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, CAMPOS);
      return;
    }
    if (registro) {
      toast.success('Se guardaron los cambios.');
      router.refresh();
      return;
    }
    toast.success('Se creó la cuenta contable.');
    router.push('/administracion/catalogos/cuentas-contables');
  });

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="max-w-xl space-y-4">
      <CampoTexto
        control={formulario.control}
        nombre="codigo"
        etiqueta="Código"
        descripcion="De 2 a 20 letras, números, puntos o guiones, por ejemplo 5310101."
      />
      <CampoTexto control={formulario.control} nombre="nombre" etiqueta="Nombre" />
      <BotonEnviar enviando={formulario.formState.isSubmitting}>
        {registro ? 'Guardar cambios' : 'Crear cuenta contable'}
      </BotonEnviar>
    </form>
  );
}

'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm, type Control, type FieldValues, type Path } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { BotonEnviar, CampoSeleccion, CampoTexto } from '@/components/comunes/formulario';
import { esquemaDeEdicionDeUsuario, esquemaDeUsuarioNuevo } from '@/lib/usuarios';
import { crearUsuario, editarUsuario } from '@/server/acciones/usuarios';

/** Unidad que se puede elegir como unidad principal. */
export type UnidadElegible = { id: string; codigo: string; nombre: string };

type DatosNuevo = z.input<typeof esquemaDeUsuarioNuevo>;
type DatosEdicion = z.input<typeof esquemaDeEdicionDeUsuario>;

const CAMPOS = ['nombre', 'correo', 'cargo', 'unidadPrincipalId'] as const;

/** Nombre, correo, cargo y unidad principal: los mismos campos al crear y al editar. */
function CamposDelUsuario<T extends FieldValues>({
  control,
  unidades,
}: {
  control: Control<T>;
  unidades: readonly UnidadElegible[];
}) {
  const campo = (nombre: (typeof CAMPOS)[number]) => nombre as Path<T>;
  return (
    <>
      <CampoTexto control={control} nombre={campo('nombre')} etiqueta="Nombre" />
      <CampoTexto
        control={control}
        nombre={campo('correo')}
        etiqueta="Correo"
        tipo="email"
        autoComplete="off"
        descripcion="Con este correo ingresa a la plataforma y recibe los avisos."
      />
      <CampoTexto
        control={control}
        nombre={campo('cargo')}
        etiqueta="Cargo (opcional)"
        autoComplete="off"
      />
      <CampoSeleccion
        control={control}
        nombre={campo('unidadPrincipalId')}
        etiqueta="Unidad principal"
        descripcion="Quien administre esta unidad podrá administrar al usuario."
        opciones={unidades.map((unidad) => ({
          valor: unidad.id,
          etiqueta: `${unidad.codigo} · ${unidad.nombre}`,
        }))}
      />
    </>
  );
}

/**
 * «Nuevo usuario» (B.1, J.9): nombre, correo, cargo, unidad principal y contraseña temporal. El
 * usuario debe cambiarla en su primer ingreso (B.7).
 */
export function FormularioDeUsuarioNuevo({
  unidades,
  largoMinimoDeClave,
}: {
  unidades: readonly UnidadElegible[];
  largoMinimoDeClave: number;
}) {
  const router = useRouter();
  const formulario = useForm<DatosNuevo, unknown, z.output<typeof esquemaDeUsuarioNuevo>>({
    resolver: zodResolver(esquemaDeUsuarioNuevo),
    defaultValues: { nombre: '', correo: '', cargo: '', unidadPrincipalId: '', clave: '' },
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await crearUsuario(datos);
    if (resultado.ok) {
      toast.success('Se creó el usuario. Deberá cambiar la contraseña temporal al ingresar.');
      router.push(`/administracion/usuarios/${resultado.datos.id}`);
      return;
    }
    aplicarErroresDeCampos(formulario, resultado.error, [...CAMPOS, 'clave']);
  });

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="max-w-xl space-y-4">
      <CamposDelUsuario control={formulario.control} unidades={unidades} />
      <CampoTexto
        control={formulario.control}
        nombre="clave"
        etiqueta="Contraseña temporal"
        tipo="password"
        autoComplete="new-password"
        descripcion={`Al menos ${largoMinimoDeClave} caracteres, sin el nombre ni el correo. Entréguesela al usuario: la cambiará en su primer ingreso.`}
      />
      <BotonEnviar enviando={formulario.formState.isSubmitting} textoEnviando="Creando…">
        Crear usuario
      </BotonEnviar>
    </form>
  );
}

/** Edición del nombre, el correo, el cargo y la unidad principal de un usuario (B.1). */
export function FormularioDeEdicionDeUsuario({
  usuario,
  unidades,
}: {
  usuario: DatosEdicion;
  unidades: readonly UnidadElegible[];
}) {
  const router = useRouter();
  const formulario = useForm<DatosEdicion, unknown, z.output<typeof esquemaDeEdicionDeUsuario>>({
    resolver: zodResolver(esquemaDeEdicionDeUsuario),
    defaultValues: usuario,
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await editarUsuario(datos);
    if (resultado.ok) {
      toast.success('Se guardaron los cambios.');
      router.refresh();
      return;
    }
    aplicarErroresDeCampos(formulario, resultado.error, CAMPOS);
  });

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="max-w-xl space-y-4">
      <CamposDelUsuario control={formulario.control} unidades={unidades} />
      <BotonEnviar enviando={formulario.formState.isSubmitting}>Guardar cambios</BotonEnviar>
    </form>
  );
}

'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { BotonEnviar, CampoAreaDeTexto, CampoTexto } from '@/components/comunes/formulario';
import {
  esquemaDeRolNuevo,
  LARGO_MAXIMO_DE_DESCRIPCION_DE_ROL,
  LARGO_MAXIMO_DE_NOMBRE_DE_ROL,
} from '@/lib/roles';
import { crearRol, editarRol } from '@/server/acciones/roles';
import type { GrupoDePermisos } from '@/server/permisos/catalogo';

import { MatrizDePermisos } from './matriz-de-permisos';

type Datos = z.input<typeof esquemaDeRolNuevo>;

type RolExistente = {
  id: string;
  version: number;
  nombre: string;
  descripcion: string;
  esSistema: boolean;
  permisos: readonly string[];
};

/**
 * Nombre, descripción y matriz de permisos de un rol (B.2, L.2). Sin `rol`, crea uno nuevo y lleva a
 * su ficha; con `rol`, guarda los cambios. El nombre de un rol de sistema no se cambia. Con
 * `soloLectura` muestra la matriz sin poder cambiarla y sin botón.
 */
export function FormularioDeRol({
  grupos,
  rol,
  soloLectura = false,
}: {
  grupos: readonly GrupoDePermisos[];
  rol?: RolExistente;
  soloLectura?: boolean;
}) {
  const router = useRouter();
  const formulario = useForm<Datos, unknown, z.output<typeof esquemaDeRolNuevo>>({
    resolver: zodResolver(esquemaDeRolNuevo),
    defaultValues: {
      nombre: rol?.nombre ?? '',
      descripcion: rol?.descripcion ?? '',
      permisos: [...(rol?.permisos ?? [])],
    },
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = rol
      ? await editarRol({ ...datos, id: rol.id, version: rol.version })
      : await crearRol(datos);
    if (resultado.ok) {
      if (rol) {
        toast.success('Se guardaron los cambios del rol.');
        router.refresh();
      } else {
        toast.success('Se creó el rol.');
        router.push(`/administracion/roles/${resultado.datos.id}`);
      }
      return;
    }
    aplicarErroresDeCampos(formulario, resultado.error, ['nombre', 'descripcion', 'permisos']);
  });

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="space-y-6">
      {!soloLectura && (
        <div className="max-w-xl space-y-4">
          {rol?.esSistema ? (
            <p className="text-sm text-muted-foreground">
              Es un rol de sistema: su nombre no se cambia, y sí su descripción y sus permisos.
            </p>
          ) : (
            <CampoTexto
              control={formulario.control}
              nombre="nombre"
              etiqueta="Nombre del rol"
              descripcion={`De 3 a ${LARGO_MAXIMO_DE_NOMBRE_DE_ROL} caracteres. No puede repetirse.`}
            />
          )}
          <CampoAreaDeTexto
            control={formulario.control}
            nombre="descripcion"
            etiqueta="Descripción"
            descripcion="Qué hace quien tiene este rol. Opcional."
            largoMaximo={LARGO_MAXIMO_DE_DESCRIPCION_DE_ROL}
          />
        </div>
      )}

      <section aria-labelledby="matriz-de-permisos" className="space-y-3">
        <div className="space-y-1">
          <h2 id="matriz-de-permisos" className="text-lg font-semibold">
            Permisos
          </h2>
          <p className="text-sm text-muted-foreground">
            Marque lo que puede hacer quien tenga este rol. Dónde lo hace lo define la unidad de
            alcance de cada asignación.
          </p>
        </div>
        <Controller
          control={formulario.control}
          name="permisos"
          render={({ field, fieldState }) => (
            <MatrizDePermisos
              grupos={grupos}
              marcadas={field.value ?? []}
              alCambiar={field.onChange}
              deshabilitada={soloLectura}
              error={fieldState.error?.message}
            />
          )}
        />
      </section>

      {!soloLectura && (
        <BotonEnviar enviando={formulario.formState.isSubmitting}>
          {rol ? 'Guardar cambios' : 'Crear rol'}
        </BotonEnviar>
      )}
    </form>
  );
}

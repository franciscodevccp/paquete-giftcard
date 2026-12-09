'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { BotonEnviar } from '@/components/comunes/formulario';
import { Field, FieldError } from '@/components/ui/field';
import { esquemaDeReglaDeAlerta } from '@/lib/alertas';
import { editarReglaDeAlerta } from '@/server/acciones/alertas';

type Datos = z.input<typeof esquemaDeReglaDeAlerta>;
type Casillas = 'activa' | 'canalPlataforma' | 'canalCorreo' | 'alResponsable';

const CASILLAS: { campo: Casillas; etiqueta: string; descripcion: string }[] = [
  {
    campo: 'activa',
    etiqueta: 'Alerta activa',
    descripcion: 'Desactivada, la plataforma no la genera y resuelve las que estén activas.',
  },
  {
    campo: 'canalPlataforma',
    etiqueta: 'Notificación en la plataforma',
    descripcion: 'Aviso en la campana y en «Mis notificaciones».',
  },
  {
    campo: 'canalCorreo',
    etiqueta: 'Correo',
    descripcion: 'Aviso por correo a quien lo tenga activo en sus preferencias.',
  },
  {
    campo: 'alResponsable',
    etiqueta: 'Avisar al responsable',
    descripcion: 'La persona a cargo del registro que origina la alerta.',
  },
];

/**
 * Casilla con su etiqueta visible y un área de al menos 44 píxeles. La explicación queda como su
 * descripción, para que el nombre de la casilla sea solo su etiqueta.
 */
function Casilla({
  id,
  etiqueta,
  descripcion,
  marcada,
  deshabilitada = false,
  alCambiar,
}: {
  id: string;
  etiqueta: string;
  descripcion?: string;
  marcada: boolean;
  deshabilitada?: boolean;
  alCambiar: (marcada: boolean) => void;
}) {
  return (
    <div className="py-1">
      <label
        htmlFor={id}
        className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-1 text-sm font-medium has-disabled:cursor-default md:min-h-9"
      >
        <input
          id={id}
          type="checkbox"
          className="size-4 shrink-0 accent-primary"
          checked={marcada}
          disabled={deshabilitada}
          aria-describedby={descripcion ? `${id}-descripcion` : undefined}
          onChange={(evento) => alCambiar(evento.target.checked)}
        />
        {etiqueta}
      </label>
      {descripcion && (
        <p id={`${id}-descripcion`} className="pl-8 text-sm text-muted-foreground">
          {descripcion}
        </p>
      )}
    </div>
  );
}

/**
 * Edición de una regla de alerta (T7.2, RN-95): si está activa, sus canales, si avisa al
 * responsable y sus roles destinatarios. El cambio rige desde la evaluación siguiente, que la
 * plataforma hace cada hora.
 */
export function FormularioDeRegla({
  regla,
  roles,
}: {
  regla: {
    id: string;
    version: number;
    activa: boolean;
    canalPlataforma: boolean;
    canalCorreo: boolean;
    alResponsable: boolean;
    seDesactiva: boolean;
    rolIds: string[];
  };
  roles: { valor: string; etiqueta: string }[];
}) {
  const router = useRouter();
  const formulario = useForm<Datos, unknown, z.output<typeof esquemaDeReglaDeAlerta>>({
    resolver: zodResolver(esquemaDeReglaDeAlerta),
    defaultValues: {
      id: regla.id,
      version: regla.version,
      activa: regla.activa,
      canalPlataforma: regla.canalPlataforma,
      canalCorreo: regla.canalCorreo,
      alResponsable: regla.alResponsable,
      roles: regla.rolIds,
    },
  });
  const valores = useWatch({ control: formulario.control });
  const elegidos = valores.roles ?? [];
  const { errors } = formulario.formState;

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await editarReglaDeAlerta(datos);
    if (resultado.ok) {
      toast.success('Se guardó la regla. Rige desde la próxima revisión, que es cada hora.');
      router.refresh();
      return;
    }
    aplicarErroresDeCampos(formulario, resultado.error, ['activa', 'roles']);
  });

  const cambiar = (campo: Casillas, marcada: boolean) =>
    formulario.setValue(campo, marcada, { shouldDirty: true });
  const marcarRol = (id: string, marcada: boolean) =>
    formulario.setValue(
      'roles',
      marcada ? [...elegidos, id] : elegidos.filter((otro) => otro !== id),
      { shouldDirty: true },
    );

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="max-w-2xl space-y-6">
      <Field data-invalid={Boolean(errors.activa)}>
        <fieldset className="space-y-1 rounded-lg border p-4">
          <legend className="px-1 text-sm font-semibold">Regla y canales</legend>
          {CASILLAS.map(({ campo, etiqueta, descripcion }) => (
            <Casilla
              key={campo}
              id={`regla-${campo}`}
              etiqueta={etiqueta}
              descripcion={
                campo === 'activa' && !regla.seDesactiva
                  ? 'Es un control de seguridad: siempre está activa.'
                  : descripcion
              }
              marcada={Boolean(valores[campo])}
              deshabilitada={campo === 'activa' && !regla.seDesactiva}
              alCambiar={(marcada) => cambiar(campo, marcada)}
            />
          ))}
        </fieldset>
        <FieldError errors={[errors.activa]} />
      </Field>

      <Field data-invalid={Boolean(errors.roles)}>
        <fieldset className="space-y-1 rounded-lg border p-4">
          <legend className="px-1 text-sm font-semibold">Roles destinatarios</legend>
          <p className="text-sm text-muted-foreground">
            Reciben el aviso las personas con uno de estos roles en la unidad de la alerta o en una
            superior. Solo se ofrecen los roles activos que pueden ver alertas.
          </p>
          {roles.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hay roles activos que vean alertas.</p>
          ) : (
            <ul className="grid gap-x-4 sm:grid-cols-2">
              {roles.map((rol) => (
                <li key={rol.valor}>
                  <Casilla
                    id={`rol-${rol.valor}`}
                    etiqueta={rol.etiqueta}
                    marcada={elegidos.includes(rol.valor)}
                    alCambiar={(marcada) => marcarRol(rol.valor, marcada)}
                  />
                </li>
              ))}
            </ul>
          )}
        </fieldset>
        <FieldError errors={[errors.roles]} />
      </Field>

      <BotonEnviar enviando={formulario.formState.isSubmitting}>Guardar regla</BotonEnviar>
    </form>
  );
}

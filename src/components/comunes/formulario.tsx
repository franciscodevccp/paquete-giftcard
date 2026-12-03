'use client';

import type { ReactNode } from 'react';
import {
  Controller,
  type Control,
  type ControllerFieldState,
  type FieldPath,
  type FieldValues,
} from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useFormularioListo } from '@/hooks/use-formulario-listo';

/*
 * Campos de formulario con su error junto al campo (docs/06-modulos-y-pantallas.md y
 * .claude/rules/interfaz.md). Se usan con react-hook-form y el mismo esquema Zod de la acción:
 * `useForm({ resolver: zodResolver(esquema) })`. Al enviar con errores, react-hook-form pone el
 * foco en el primero.
 */

type CampoBase<T extends FieldValues> = {
  control: Control<T>;
  nombre: FieldPath<T>;
  etiqueta: string;
  descripcion?: string;
};

function Ayuda({ descripcion, estado }: { descripcion?: string; estado: ControllerFieldState }) {
  return (
    <>
      {descripcion && <FieldDescription>{descripcion}</FieldDescription>}
      {estado.invalid && <FieldError errors={[estado.error]} />}
    </>
  );
}

export function CampoTexto<T extends FieldValues>({
  control,
  nombre,
  etiqueta,
  descripcion,
  tipo = 'text',
  autoComplete,
  modoDeEntrada,
}: CampoBase<T> & {
  tipo?: 'text' | 'email' | 'tel' | 'number' | 'date' | 'time' | 'password';
  autoComplete?: string;
  /** Teclado que muestra el teléfono, por ejemplo `numeric` para un número escrito como texto. */
  modoDeEntrada?: 'numeric' | 'decimal';
}) {
  return (
    <Controller
      control={control}
      name={nombre}
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid}>
          <FieldLabel htmlFor={field.name}>{etiqueta}</FieldLabel>
          <Input
            {...field}
            value={(field.value as string | number | undefined) ?? ''}
            id={field.name}
            type={tipo}
            autoComplete={autoComplete}
            inputMode={modoDeEntrada}
            aria-invalid={fieldState.invalid}
          />
          <Ayuda descripcion={descripcion} estado={fieldState} />
        </Field>
      )}
    />
  );
}

export function CampoAreaDeTexto<T extends FieldValues>({
  control,
  nombre,
  etiqueta,
  descripcion,
  largoMaximo,
}: CampoBase<T> & { largoMaximo?: number }) {
  return (
    <Controller
      control={control}
      name={nombre}
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid}>
          <FieldLabel htmlFor={field.name}>{etiqueta}</FieldLabel>
          <Textarea
            {...field}
            value={(field.value as string | undefined) ?? ''}
            id={field.name}
            maxLength={largoMaximo}
            aria-invalid={fieldState.invalid}
          />
          <Ayuda descripcion={descripcion} estado={fieldState} />
        </Field>
      )}
    />
  );
}

export function CampoSeleccion<T extends FieldValues>({
  control,
  nombre,
  etiqueta,
  descripcion,
  opciones,
  textoVacio = 'Seleccione',
}: CampoBase<T> & {
  opciones: readonly { valor: string; etiqueta: string }[];
  textoVacio?: string;
}) {
  return (
    <Controller
      control={control}
      name={nombre}
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid}>
          <FieldLabel htmlFor={field.name}>{etiqueta}</FieldLabel>
          <Select
            name={field.name}
            value={(field.value as string | undefined) ?? ''}
            onValueChange={field.onChange}
          >
            <SelectTrigger
              ref={field.ref}
              id={field.name}
              className="w-full"
              aria-invalid={fieldState.invalid}
              onBlur={field.onBlur}
            >
              <SelectValue placeholder={textoVacio} />
            </SelectTrigger>
            <SelectContent>
              {opciones.map((opcion) => (
                <SelectItem key={opcion.valor} value={opcion.valor}>
                  {opcion.etiqueta}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Ayuda descripcion={descripcion} estado={fieldState} />
        </Field>
      )}
    />
  );
}

/** Botón de envío: se desactiva mientras la acción está en curso. */
/**
 * Botón de envío. Se activa cuando React ya maneja el formulario en el navegador: antes, enviarlo lo
 * mandaría como un formulario común, con sus datos en la dirección, y se perdería lo escrito.
 */
export function BotonEnviar({
  enviando,
  children,
  textoEnviando = 'Guardando…',
  listo = true,
}: {
  enviando: boolean;
  children: ReactNode;
  textoEnviando?: string;
  /** Falso mientras el formulario no puede enviarse por otra razón. */
  listo?: boolean;
}) {
  const enElNavegador = useFormularioListo();
  return (
    <Button type="submit" disabled={enviando || !listo || !enElNavegador} aria-busy={enviando}>
      {enviando ? textoEnviando : children}
    </Button>
  );
}

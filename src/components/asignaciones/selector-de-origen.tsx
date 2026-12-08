'use client';

import { parseAsString, useQueryStates } from 'nuqs';
import { useId, useTransition } from 'react';

import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const CLAVES = {
  origen: parseAsString,
  lote: parseAsString,
  q: parseAsString,
  pagina: parseAsString,
  /** Tarjeta que llega elegida desde su ficha («Asignar»). */
  tarjeta: parseAsString,
};

/**
 * «Unidad de origen» del traspaso (D.6) o de la asignación (D.1): la que custodia las tarjetas. Va en
 * la URL, como los filtros de un listado, y al cambiarla se quitan la búsqueda, el lote, la página y
 * la tarjeta que venía elegida.
 */
export function SelectorDeOrigen({
  opciones,
  descripcion = 'La unidad que custodia las tarjetas. Se ofrecen las unidades a su cargo con tarjetas disponibles.',
}: {
  opciones: readonly { valor: string; etiqueta: string }[];
  descripcion?: string;
}) {
  const id = useId();
  const [, iniciarTransicion] = useTransition();
  const [valores, cambiar] = useQueryStates(CLAVES, {
    shallow: false,
    startTransition: iniciarTransicion,
  });
  return (
    <Field className="max-w-xl">
      <FieldLabel htmlFor={id}>Unidad de origen</FieldLabel>
      <Select
        value={valores.origen ?? ''}
        onValueChange={(origen) =>
          void cambiar({ origen, lote: null, q: null, pagina: null, tarjeta: null })
        }
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue placeholder="Seleccione" />
        </SelectTrigger>
        <SelectContent>
          {opciones.map((opcion) => (
            <SelectItem key={opcion.valor} value={opcion.valor}>
              {opcion.etiqueta}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <FieldDescription>{descripcion}</FieldDescription>
    </Field>
  );
}

'use client';

import { debounce, parseAsString, useQueryStates } from 'nuqs';
import { useId, useMemo, useTransition } from 'react';

import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { LARGO_MAXIMO_DE_BUSQUEDA } from '@/lib/listados';

/** Valor de la opción «Todos»: quita el filtro de la URL. */
const TODOS = '__todos__';

export type FiltroDeListado = {
  clave: string;
  etiqueta: string;
  opciones: readonly { valor: string; etiqueta: string }[];
};

type Propiedades = {
  /** Etiqueta del cuadro de búsqueda, por ejemplo «Buscar por identificador». */
  etiquetaDeBusqueda?: string;
  filtros?: readonly FiltroDeListado[];
};

/**
 * Búsqueda y filtros de un listado (docs/06-modulos-y-pantallas.md, regla 3). Escriben en la URL,
 * vuelven a la primera página y piden al servidor el listado nuevo. El servidor valida cada valor
 * contra su lista cerrada (src/lib/listados.ts).
 */
export function FiltrosDeListado({ etiquetaDeBusqueda = 'Buscar', filtros = [] }: Propiedades) {
  const id = useId();
  const [, iniciarTransicion] = useTransition();
  // Todas las claves son texto: la búsqueda (q), la página y cada filtro. Un valor nulo se quita
  // de la URL.
  const claves = useMemo(
    () =>
      Object.fromEntries(
        ['q', 'pagina', ...filtros.map((filtro) => filtro.clave)].map((clave) => [
          clave,
          parseAsString,
        ]),
      ),
    [filtros],
  );
  const [valores, cambiar] = useQueryStates(claves, {
    shallow: false,
    startTransition: iniciarTransicion,
  });

  return (
    <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-end">
      <Field className="md:w-72">
        <FieldLabel htmlFor={`${id}-busqueda`}>{etiquetaDeBusqueda}</FieldLabel>
        <Input
          id={`${id}-busqueda`}
          type="search"
          value={valores.q ?? ''}
          maxLength={LARGO_MAXIMO_DE_BUSQUEDA}
          onChange={(evento) => {
            const texto = evento.target.value;
            void cambiar(
              { q: texto === '' ? null : texto, pagina: null },
              { limitUrlUpdates: texto === '' ? undefined : debounce(400) },
            );
          }}
        />
      </Field>
      {filtros.map((filtro) => (
        <Field key={filtro.clave} className="md:w-56">
          <FieldLabel htmlFor={`${id}-${filtro.clave}`}>{filtro.etiqueta}</FieldLabel>
          <Select
            value={valores[filtro.clave] ?? TODOS}
            onValueChange={(valor) => {
              void cambiar({ [filtro.clave]: valor === TODOS ? null : valor, pagina: null });
            }}
          >
            <SelectTrigger id={`${id}-${filtro.clave}`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TODOS}>Todos</SelectItem>
              {filtro.opciones.map((opcion) => (
                <SelectItem key={opcion.valor} value={opcion.valor}>
                  {opcion.etiqueta}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      ))}
    </div>
  );
}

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

/**
 * Un filtro del listado: una lista cerrada de opciones (si no se indica el tipo), un texto libre o un
 * día. El día va a la URL como `aaaa-mm-dd`, el valor que entrega el selector de fecha del navegador.
 */
export type FiltroDeListado = { clave: string; etiqueta: string } & (
  | { tipo?: 'opciones'; opciones: readonly { valor: string; etiqueta: string }[] }
  | { tipo: 'texto' }
  | { tipo: 'dia' }
);

type Propiedades = {
  /** Etiqueta del cuadro de búsqueda, por ejemplo «Buscar por identificador». */
  etiquetaDeBusqueda?: string;
  filtros?: readonly FiltroDeListado[];
  /** Muestra el cuadro de búsqueda. Los reportes no lo tienen: solo su panel de parámetros. */
  conBusqueda?: boolean;
};

const ANCHO: Record<NonNullable<FiltroDeListado['tipo']>, string> = {
  opciones: 'md:w-56',
  texto: 'md:w-56',
  dia: 'md:w-44',
};

/**
 * Búsqueda y filtros de un listado (docs/06-modulos-y-pantallas.md, regla 3). Escriben en la URL,
 * vuelven a la primera página y piden al servidor el listado nuevo. El servidor valida cada valor
 * contra su lista cerrada o su formato (src/lib/listados.ts).
 */
export function FiltrosDeListado({
  etiquetaDeBusqueda = 'Buscar',
  filtros = [],
  conBusqueda = true,
}: Propiedades) {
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

  /** Cambia un valor y vuelve a la primera página. Mientras se escribe, espera a que se termine. */
  const escribir = (clave: string, texto: string) => {
    void cambiar(
      { [clave]: texto === '' ? null : texto, pagina: null },
      { limitUrlUpdates: texto === '' ? undefined : debounce(400) },
    );
  };
  const elegir = (clave: string, valor: string | null) => {
    void cambiar({ [clave]: valor, pagina: null });
  };

  function control(filtro: FiltroDeListado, idDelCampo: string) {
    const valor = valores[filtro.clave] ?? null;
    switch (filtro.tipo) {
      case 'texto':
        return (
          <Input
            id={idDelCampo}
            type="search"
            value={valor ?? ''}
            maxLength={LARGO_MAXIMO_DE_BUSQUEDA}
            onChange={(evento) => escribir(filtro.clave, evento.target.value)}
          />
        );
      case 'dia':
        return (
          <Input
            id={idDelCampo}
            type="date"
            value={valor ?? ''}
            min="2000-01-01"
            max="2100-12-31"
            onChange={(evento) => elegir(filtro.clave, evento.target.value || null)}
          />
        );
      default:
        return (
          <Select
            value={valor ?? TODOS}
            onValueChange={(elegido) => elegir(filtro.clave, elegido === TODOS ? null : elegido)}
          >
            <SelectTrigger id={idDelCampo} className="w-full">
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
        );
    }
  }

  return (
    <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-end">
      {conBusqueda && (
        <Field className="md:w-72">
          <FieldLabel htmlFor={`${id}-busqueda`}>{etiquetaDeBusqueda}</FieldLabel>
          <Input
            id={`${id}-busqueda`}
            type="search"
            value={valores.q ?? ''}
            maxLength={LARGO_MAXIMO_DE_BUSQUEDA}
            onChange={(evento) => escribir('q', evento.target.value)}
          />
        </Field>
      )}
      {filtros.map((filtro) => (
        <Field key={filtro.clave} className={ANCHO[filtro.tipo ?? 'opciones']}>
          <FieldLabel htmlFor={`${id}-${filtro.clave}`}>{filtro.etiqueta}</FieldLabel>
          {control(filtro, `${id}-${filtro.clave}`)}
        </Field>
      ))}
    </div>
  );
}

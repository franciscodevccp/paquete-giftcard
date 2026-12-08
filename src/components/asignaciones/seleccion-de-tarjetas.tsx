'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';

/**
 * Tarjetas elegidas para un traspaso (D.6) o, desde T3.2, para una asignación: la búsqueda, los
 * filtros y la paginación de la lista viajan en la URL, y lo elegido se guarda aquí. El proveedor va
 * en el `layout.tsx` de la pantalla, que no se vuelve a montar al cambiar de página: así la selección
 * se conserva mientras se busca. Al salir de la pantalla se descarta.
 */

export type TarjetaElegida = { id: string; identificador: string; montoInicial: number };

type Seleccion = {
  /** Unidad de origen de las tarjetas elegidas: si cambia, la selección empieza de nuevo. */
  origenId: string | null;
  tarjetas: ReadonlyMap<string, TarjetaElegida>;
};

const SIN_SELECCION: Seleccion = { origenId: null, tarjetas: new Map() };

const ContextoDeSeleccion = createContext<{
  seleccion: Seleccion;
  cambiar: (cambio: (actual: Seleccion) => Seleccion) => void;
} | null>(null);

export function ProveedorDeSeleccionDeTarjetas({ children }: { children: ReactNode }) {
  const [seleccion, setSeleccion] = useState<Seleccion>(SIN_SELECCION);
  return (
    <ContextoDeSeleccion value={{ seleccion, cambiar: setSeleccion }}>
      {children}
    </ContextoDeSeleccion>
  );
}

/** Las tarjetas elegidas de la unidad de origen y lo que cambia la selección. */
export function useSeleccionDeTarjetas(origenId: string) {
  const contexto = useContext(ContextoDeSeleccion);
  if (!contexto) throw new Error('Falta ProveedorDeSeleccionDeTarjetas en la pantalla');
  const { seleccion, cambiar } = contexto;
  const vigentes = seleccion.origenId === origenId ? seleccion.tarjetas : SIN_SELECCION.tarjetas;

  /** Aplica un cambio a la selección de esta unidad de origen; la de otra unidad se descarta. */
  const modificar = (cambio: (tarjetas: Map<string, TarjetaElegida>) => void) =>
    cambiar((actual) => {
      const tarjetas = new Map(actual.origenId === origenId ? actual.tarjetas : []);
      cambio(tarjetas);
      return { origenId, tarjetas };
    });

  return {
    elegidas: [...vigentes.values()].sort((a, b) => a.identificador.localeCompare(b.identificador)),
    estaElegida: (id: string) => vigentes.has(id),
    alternar: (tarjeta: TarjetaElegida) =>
      modificar((tarjetas) => {
        if (tarjetas.has(tarjeta.id)) tarjetas.delete(tarjeta.id);
        else tarjetas.set(tarjeta.id, tarjeta);
      }),
    agregar: (nuevas: readonly TarjetaElegida[]) =>
      modificar((tarjetas) => {
        for (const tarjeta of nuevas) tarjetas.set(tarjeta.id, tarjeta);
      }),
    quitar: (id: string) => modificar((tarjetas) => tarjetas.delete(id)),
    vaciar: () => modificar((tarjetas) => tarjetas.clear()),
  };
}

/** Casilla de la primera columna de la lista: elige o quita una tarjeta. */
export function CasillaDeTarjeta({
  origenId,
  tarjeta,
}: {
  origenId: string;
  tarjeta: TarjetaElegida;
}) {
  const { estaElegida, alternar } = useSeleccionDeTarjetas(origenId);
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 md:min-h-9">
      <input
        type="checkbox"
        className="size-5 shrink-0 accent-primary"
        checked={estaElegida(tarjeta.id)}
        onChange={() => alternar(tarjeta)}
        aria-label={`Elegir ${tarjeta.identificador}`}
      />
      <span className="break-all">{tarjeta.identificador}</span>
    </label>
  );
}

/** «Seleccionar las de esta página»: elige todas las tarjetas de la página de la lista. */
export function SeleccionarPagina({
  origenId,
  tarjetas,
}: {
  origenId: string;
  tarjetas: readonly TarjetaElegida[];
}) {
  const { agregar, estaElegida } = useSeleccionDeTarjetas(origenId);
  const todas = tarjetas.every((tarjeta) => estaElegida(tarjeta.id));
  return (
    <Button
      type="button"
      variant="outline"
      disabled={tarjetas.length === 0 || todas}
      onClick={() => agregar(tarjetas)}
    >
      Seleccionar las de esta página
    </Button>
  );
}

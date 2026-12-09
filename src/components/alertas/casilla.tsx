'use client';

/**
 * Casilla con su etiqueta visible y un área de al menos 44 píxeles. La explicación queda como su
 * descripción, para que el nombre de la casilla sea solo su etiqueta.
 */
export function Casilla({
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

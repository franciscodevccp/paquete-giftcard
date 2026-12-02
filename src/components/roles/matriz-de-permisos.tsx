'use client';

import { Field, FieldError } from '@/components/ui/field';
import type { GrupoDePermisos } from '@/server/permisos/catalogo';

/**
 * Matriz de permisos de un rol (B.2; docs/06-modulos-y-pantallas.md): una casilla por permiso,
 * agrupadas por módulo. Cada casilla lleva su etiqueta y un área de al menos 44 píxeles.
 */
export function MatrizDePermisos({
  grupos,
  marcadas,
  alCambiar,
  deshabilitada = false,
  error,
}: {
  grupos: readonly GrupoDePermisos[];
  marcadas: readonly string[];
  alCambiar: (marcadas: string[]) => void;
  deshabilitada?: boolean;
  error?: string;
}) {
  const marcar = (clave: string, marcada: boolean) =>
    alCambiar(marcada ? [...marcadas, clave] : marcadas.filter((otra) => otra !== clave));

  return (
    <Field data-invalid={Boolean(error)} className="gap-4">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {grupos.map((grupo) => (
          <fieldset key={grupo.modulo} className="rounded-lg border p-4">
            <legend className="px-1 font-medium">{grupo.nombre}</legend>
            <ul className="space-y-1">
              {grupo.permisos.map(({ clave, descripcion }) => {
                const id = `permiso-${clave}`;
                return (
                  <li key={clave}>
                    <label
                      htmlFor={id}
                      className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-1 text-sm has-disabled:cursor-default md:min-h-9"
                    >
                      <input
                        id={id}
                        type="checkbox"
                        className="size-4 shrink-0 accent-primary"
                        checked={marcadas.includes(clave)}
                        disabled={deshabilitada}
                        onChange={(evento) => marcar(clave, evento.target.checked)}
                      />
                      {descripcion}
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        ))}
      </div>
      {error && <FieldError errors={[{ message: error }]} />}
    </Field>
  );
}

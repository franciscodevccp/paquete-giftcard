'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import type { Ref } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { BotonEnviar } from '@/components/comunes/formulario';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { esquemaDeTransiciones } from '@/lib/configuracion';
import { editarTransiciones } from '@/server/acciones/configuracion';
import type { FilaDeTransicion } from '@/server/consultas/estados';

type Datos = z.input<typeof esquemaDeTransiciones>;

/** Casilla de una celda, con su nombre para los lectores de pantalla y un área de 44 píxeles. */
function Casilla({
  etiqueta,
  marcada,
  deshabilitada,
  alCambiar,
  referencia,
}: {
  etiqueta: string;
  marcada: boolean;
  deshabilitada: boolean;
  alCambiar: (marcada: boolean) => void;
  referencia: Ref<HTMLInputElement>;
}) {
  return (
    <label className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center has-disabled:cursor-default md:min-h-9 md:min-w-9">
      <input
        ref={referencia}
        type="checkbox"
        className="size-4 accent-primary"
        checked={marcada}
        disabled={deshabilitada}
        onChange={(evento) => alCambiar(evento.target.checked)}
      />
      <span className="sr-only">{etiqueta}</span>
    </label>
  );
}

/**
 * Transiciones de la tarjeta (L.4, C.8; docs/05-reglas-de-negocio.md, sección 1.2), en un solo
 * formulario: habilitar o deshabilitar cada transición manual y decidir si exige motivo. Se guardan
 * solo las que cambiaron, cada una con su versión. Las automáticas las hace la plataforma y no se
 * editan, y las que exigen motivo por regla lo exigen siempre.
 */
export function FormularioDeTransiciones({
  transiciones,
}: {
  transiciones: readonly FilaDeTransicion[];
}) {
  const router = useRouter();
  const formulario = useForm<Datos, unknown, z.output<typeof esquemaDeTransiciones>>({
    resolver: zodResolver(esquemaDeTransiciones),
    defaultValues: {
      transiciones: transiciones.map(({ id, version, activa, requiereMotivo }) => ({
        id,
        version,
        activa,
        requiereMotivo,
      })),
    },
  });
  const enviando = formulario.formState.isSubmitting;

  const enviar = formulario.handleSubmit(async (datos) => {
    const cambiadas = datos.transiciones.filter((pedida, indice) => {
      const original = transiciones[indice];
      return (
        original !== undefined &&
        (pedida.activa !== original.activa || pedida.requiereMotivo !== original.requiereMotivo)
      );
    });
    if (cambiadas.length === 0) {
      toast.info('No hay cambios para guardar.');
      return;
    }
    const resultado = await editarTransiciones({ transiciones: cambiadas });
    if (resultado.ok) {
      const { cambios } = resultado.datos;
      toast.success(
        cambios === 1
          ? 'Se guardó el cambio de 1 transición.'
          : `Se guardaron los cambios de ${cambios} transiciones.`,
      );
      router.refresh();
      return;
    }
    const { error } = resultado;
    toast.error(
      error.campos?.transiciones?.[0] ??
        (error.tipo === 'ERROR_INTERNO'
          ? `${error.mensaje} Código: ${error.codigo}.`
          : error.mensaje),
    );
  });

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="space-y-4">
      <div className="rounded-lg border">
        <Table aria-label="Transiciones de la tarjeta">
          <TableHeader>
            <TableRow>
              <TableHead className="sticky left-0 z-10 bg-background">Regla</TableHead>
              <TableHead>Desde</TableHead>
              <TableHead>Hacia</TableHead>
              <TableHead>Acción</TableHead>
              <TableHead>Permiso que exige</TableHead>
              <TableHead className="text-center">Habilitada</TableHead>
              <TableHead className="text-center">Exige motivo</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {transiciones.map((transicion, indice) => {
              const nombre = `${transicion.regla}, de ${transicion.desde} a ${transicion.hacia}`;
              return (
                <TableRow key={transicion.id}>
                  <TableCell className="sticky left-0 bg-background font-medium">
                    {transicion.regla}
                  </TableCell>
                  <TableCell>{transicion.desde}</TableCell>
                  <TableCell>{transicion.hacia}</TableCell>
                  <TableCell>{transicion.accion}</TableCell>
                  <TableCell>
                    {transicion.automatica ? (
                      <span className="text-muted-foreground">La hace la plataforma</span>
                    ) : (
                      transicion.permiso
                    )}
                  </TableCell>
                  <TableCell className="text-center">
                    <Controller
                      control={formulario.control}
                      name={`transiciones.${indice}.activa`}
                      render={({ field }) => (
                        <Casilla
                          etiqueta={`Habilitada: ${nombre}`}
                          marcada={field.value}
                          deshabilitada={transicion.automatica || enviando}
                          alCambiar={field.onChange}
                          referencia={field.ref}
                        />
                      )}
                    />
                  </TableCell>
                  <TableCell className="text-center whitespace-nowrap">
                    <Controller
                      control={formulario.control}
                      name={`transiciones.${indice}.requiereMotivo`}
                      render={({ field }) => (
                        <Casilla
                          etiqueta={`Exige motivo: ${nombre}`}
                          marcada={field.value}
                          deshabilitada={
                            transicion.automatica || transicion.motivoObligatorio || enviando
                          }
                          alCambiar={field.onChange}
                          referencia={field.ref}
                        />
                      )}
                    />
                    {transicion.motivoObligatorio && (
                      <span className="text-xs text-muted-foreground">Por regla</span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <ul className="max-w-3xl list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        <li>
          «Habilitada»: la plataforma ofrece la acción para ese cambio de estado. Si se deshabilita,
          nadie puede hacer ese cambio hasta que se habilite de nuevo.
        </li>
        <li>«Exige motivo»: al confirmar el cambio se pide un motivo.</li>
        <li>
          Las transiciones automáticas, como el vencimiento, las hace la plataforma y no se editan.
          Las que exigen motivo «Por regla» lo exigen siempre.
        </li>
      </ul>

      <BotonEnviar enviando={enviando}>Guardar transiciones</BotonEnviar>
    </form>
  );
}

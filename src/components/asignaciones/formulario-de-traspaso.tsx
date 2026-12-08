'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { BotonEnviar, CampoAreaDeTexto, CampoSeleccion } from '@/components/comunes/formulario';
import { Button } from '@/components/ui/button';
import { formatearEntero, formatearMonto } from '@/lib/formato';
import {
  esquemaDeTraspaso,
  LARGO_MAXIMO_DE_LA_OBSERVACION,
  perteneceALaUnidadOSuperior,
  type TraspasoNuevo,
} from '@/lib/traspasos';
import { registrarTraspaso } from '@/server/acciones/asignaciones';
import type { PersonaParaTraspasar, UnidadParaTraspasar } from '@/server/consultas/traspasos';

import { useSeleccionDeTarjetas } from './seleccion-de-tarjetas';

type Datos = z.input<typeof esquemaDeTraspaso>;
type Opcion = { valor: string; etiqueta: string };

const CAMPOS = [
  'tarjetaIds',
  'unidadDestinoId',
  'entregadoPorId',
  'recibidoPorId',
  'observacion',
] as const;

const cantidadDeTarjetas = (cantidad: number) =>
  cantidad === 1 ? '1 tarjeta' : `${formatearEntero(cantidad)} tarjetas`;

/**
 * Datos del traspaso de custodia (D.6, RN-26): las tarjetas elegidas en la lista, la unidad de
 * destino, quién entrega, quién recibe y una observación. Quien recibe se elige entre las personas de
 * la unidad de destino o de una superior. Al registrarlo, lleva al comprobante.
 */
export function FormularioDeTraspaso({
  origen,
  destinos,
  entregan,
  personas,
}: {
  origen: UnidadParaTraspasar;
  destinos: readonly UnidadParaTraspasar[];
  entregan: readonly Opcion[];
  personas: readonly PersonaParaTraspasar[];
}) {
  const router = useRouter();
  const idDelResumen = useId();
  const { elegidas, quitar, vaciar } = useSeleccionDeTarjetas(origen.valor);
  const formulario = useForm<Datos, unknown, TraspasoNuevo>({
    resolver: zodResolver(esquemaDeTraspaso),
    defaultValues: {
      tarjetaIds: [],
      unidadDestinoId: '',
      entregadoPorId: entregan.length === 1 ? (entregan[0]?.valor ?? '') : '',
      recibidoPorId: '',
      observacion: '',
    },
  });

  const destinoId = useWatch({ control: formulario.control, name: 'unidadDestinoId' });
  const recibidoPorId = useWatch({ control: formulario.control, name: 'recibidoPorId' });
  const destino = destinos.find((unidad) => unidad.valor === destinoId) ?? null;
  const reciben = useMemo(
    () =>
      destino
        ? personas
            .filter((persona) => perteneceALaUnidadOSuperior(persona.ruta, destino.ruta))
            .map(({ valor, etiqueta }) => ({ valor, etiqueta }))
        : [],
    [destino, personas],
  );
  // Al cambiar el destino, quien recibía puede dejar de corresponder: se quita.
  useEffect(() => {
    if (recibidoPorId && !reciben.some((persona) => persona.valor === recibidoPorId)) {
      formulario.setValue('recibidoPorId', '');
    }
  }, [recibidoPorId, reciben, formulario]);

  const montoTotal = elegidas.reduce((suma, tarjeta) => suma + tarjeta.montoInicial, 0);
  const errorDeTarjetas = formulario.formState.errors.tarjetaIds;
  // «Elija al menos una tarjeta» deja de valer en cuanto se elige una.
  const mensajeDeTarjetas =
    errorDeTarjetas?.message && (errorDeTarjetas.type !== 'too_small' || elegidas.length === 0)
      ? errorDeTarjetas.message
      : null;

  const registrar = formulario.handleSubmit(async (datos) => {
    const resultado = await registrarTraspaso(datos);
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, CAMPOS);
      return;
    }
    toast.success(
      `Se registró el traspaso ${resultado.datos.folio} con ${cantidadDeTarjetas(resultado.datos.tarjetas)}.`,
    );
    router.push(`/asignaciones/traspasos/${resultado.datos.id}`);
  });

  return (
    <form
      onSubmit={(evento) => {
        // Las tarjetas se eligen en la lista, fuera del formulario.
        formulario.setValue(
          'tarjetaIds',
          elegidas.map((tarjeta) => tarjeta.id),
        );
        void registrar(evento);
      }}
      noValidate
      className="max-w-2xl space-y-5"
    >
      <section aria-labelledby={idDelResumen} className="space-y-3 rounded-lg border p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 id={idDelResumen} className="font-medium">
            Tarjetas elegidas
          </h3>
          {elegidas.length > 0 && (
            <Button type="button" variant="link" className="h-auto p-0" onClick={vaciar}>
              Quitar todas
            </Button>
          )}
        </div>
        <p role="status" className="text-sm text-muted-foreground">
          {elegidas.length === 0
            ? 'Todavía no elige tarjetas. Márquelas en la lista.'
            : `${cantidadDeTarjetas(elegidas.length)} de ${origen.etiqueta}, por un monto asignado total de ${formatearMonto(montoTotal)}.`}
        </p>
        {elegidas.length > 0 && (
          <ul
            aria-label="Tarjetas elegidas"
            className="flex max-h-48 flex-wrap gap-2 overflow-y-auto"
          >
            {elegidas.map((tarjeta) => (
              <li
                key={tarjeta.id}
                className="flex items-center gap-1 rounded-md border bg-muted/40 py-0.5 pr-0.5 pl-2 text-sm"
              >
                <span className="break-all">{tarjeta.identificador}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11 md:size-7"
                  aria-label={`Quitar ${tarjeta.identificador}`}
                  onClick={() => quitar(tarjeta.id)}
                >
                  <X aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {mensajeDeTarjetas && (
          <p role="alert" className="text-sm text-destructive">
            {mensajeDeTarjetas}
          </p>
        )}
      </section>

      <CampoSeleccion
        control={formulario.control}
        nombre="unidadDestinoId"
        etiqueta="Unidad de destino"
        descripcion="La unidad que recibe las tarjetas en custodia."
        opciones={destinos
          .filter((unidad) => unidad.valor !== origen.valor)
          .map(({ valor, etiqueta }) => ({ valor, etiqueta }))}
      />
      <CampoSeleccion
        control={formulario.control}
        nombre="entregadoPorId"
        etiqueta="Entrega"
        descripcion="Persona de la unidad de origen, o de una unidad superior, que entrega las tarjetas."
        opciones={entregan}
      />
      <CampoSeleccion
        control={formulario.control}
        nombre="recibidoPorId"
        etiqueta="Recibe"
        descripcion={
          destino
            ? 'Persona de la unidad de destino, o de una unidad superior, que recibe las tarjetas.'
            : 'Elija primero la unidad de destino.'
        }
        opciones={reciben}
      />
      <CampoAreaDeTexto
        control={formulario.control}
        nombre="observacion"
        etiqueta="Observación (opcional)"
        descripcion={`Hasta ${LARGO_MAXIMO_DE_LA_OBSERVACION} caracteres. Queda en el comprobante y en el historial de cada tarjeta.`}
        largoMaximo={LARGO_MAXIMO_DE_LA_OBSERVACION}
      />
      <BotonEnviar enviando={formulario.formState.isSubmitting} textoEnviando="Registrando…">
        Registrar traspaso
      </BotonEnviar>
    </form>
  );
}

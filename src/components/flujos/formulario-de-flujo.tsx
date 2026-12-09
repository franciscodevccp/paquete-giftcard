'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Controller, useFieldArray, useForm, useWatch, type Path } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { BotonEnviar, CampoSeleccion, CampoTexto } from '@/components/comunes/formulario';
import { Button } from '@/components/ui/button';
import {
  ALCANCES_DE_NIVEL,
  DESCRIPCIONES_DE_ALCANCE,
  esquemaDeFlujoNuevo,
  LARGO_MAXIMO_DE_NOMBRE_DE_FLUJO,
  MAXIMO_DE_NIVELES,
  MINIMO_DE_NIVELES,
  NOMBRES_DE_ALCANCE,
  PLAZO_MAXIMO_DE_NIVEL,
  PRIORIDAD_MAXIMA,
  PRIORIDAD_MINIMA,
  type AlcanceDeNivel,
} from '@/lib/flujos';
import { formatearEntero } from '@/lib/formato';
import { REGIONES } from '@/lib/regiones';
import { NOMBRES_DE_TIPO, TIPOS_DE_UNIDAD, type TipoDeUnidad } from '@/lib/unidades';
import { crearFlujo, editarFlujo } from '@/server/acciones/flujos';

type Datos = z.input<typeof esquemaDeFlujoNuevo>;

export type FlujoExistente = {
  id: string;
  version: number;
  nombre: string;
  prioridad: number;
  tipoUnidad: TipoDeUnidad | null;
  regionCodigo: string | null;
  montoDesde: number | null;
  montoHasta: number | null;
  niveles: readonly {
    nombre: string;
    rolId: string;
    alcance: AlcanceDeNivel;
    plazoDiasHabiles: number;
    requiereFirma: boolean;
  }[];
};

const OPCIONES_DE_TIPO = TIPOS_DE_UNIDAD.map((tipo) => ({
  valor: tipo,
  etiqueta: NOMBRES_DE_TIPO[tipo],
}));

const OPCIONES_DE_REGION = REGIONES.map((region) => ({
  valor: region.codigo,
  etiqueta: region.nombre,
}));

const OPCIONES_DE_ALCANCE = ALCANCES_DE_NIVEL.map((alcance) => ({
  valor: alcance,
  etiqueta: NOMBRES_DE_ALCANCE[alcance],
}));

/** Un nivel nuevo: la Dirección Regional y 5 días hábiles, como los de la semilla. */
const NIVEL_NUEVO = {
  nombre: '',
  rolId: '',
  alcance: 'DIRECCION_REGIONAL',
  plazoDiasHabiles: '5',
  requiereFirma: false,
} as const satisfies Datos['niveles'][number];

/** Campos de un nivel que el servidor puede rechazar. */
const CAMPOS_DEL_NIVEL = ['nombre', 'rolId', 'alcance', 'plazoDiasHabiles'] as const;

/** Quién resuelve el nivel con el alcance elegido. */
function descripcionDelAlcance(alcance: string | undefined): string {
  return (ALCANCES_DE_NIVEL as readonly string[]).includes(alcance ?? '')
    ? DESCRIPCIONES_DE_ALCANCE[alcance as AlcanceDeNivel]
    : 'Dónde tiene el rol quien resuelve el nivel.';
}

function montoComoTexto(monto: number | null): string {
  return monto === null ? '' : formatearEntero(monto);
}

/**
 * Nombre, prioridad, condiciones y niveles de un flujo de aprobación (G.1, L.3, J.12). Sin `flujo`,
 * crea uno nuevo y lleva a su ficha; con `flujo`, guarda los cambios. Los niveles se agregan, se
 * quitan y se ordenan: van de dos a diez.
 */
export function FormularioDeFlujo({
  roles,
  flujo,
}: {
  roles: readonly { valor: string; etiqueta: string }[];
  flujo?: FlujoExistente;
}) {
  const router = useRouter();
  const formulario = useForm<Datos, unknown, z.output<typeof esquemaDeFlujoNuevo>>({
    resolver: zodResolver(esquemaDeFlujoNuevo),
    defaultValues: {
      nombre: flujo?.nombre ?? '',
      prioridad: flujo ? String(flujo.prioridad) : '',
      tipoUnidad: flujo?.tipoUnidad ?? '',
      regionCodigo: flujo?.regionCodigo ?? '',
      montoDesde: montoComoTexto(flujo?.montoDesde ?? null),
      montoHasta: montoComoTexto(flujo?.montoHasta ?? null),
      niveles: flujo
        ? flujo.niveles.map((nivel) => ({
            ...nivel,
            plazoDiasHabiles: String(nivel.plazoDiasHabiles),
          }))
        : [NIVEL_NUEVO, NIVEL_NUEVO],
    },
  });
  const niveles = useFieldArray({ control: formulario.control, name: 'niveles' });
  const valoresDeLosNiveles = useWatch({ control: formulario.control, name: 'niveles' });
  const errorDeLosNiveles =
    formulario.formState.errors.niveles?.root?.message ??
    formulario.formState.errors.niveles?.message;

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = flujo
      ? await editarFlujo({ ...datos, id: flujo.id, version: flujo.version })
      : await crearFlujo(datos);
    if (resultado.ok) {
      if (flujo) {
        toast.success('Se guardaron los cambios del flujo.');
        router.refresh();
      } else {
        toast.success('Se creó el flujo de aprobación.');
        router.push(`/administracion/flujos/${resultado.datos.id}`);
      }
      return;
    }
    const campos: Path<Datos>[] = [
      'nombre',
      'prioridad',
      'tipoUnidad',
      'regionCodigo',
      'montoDesde',
      'montoHasta',
      'niveles',
    ];
    for (let indice = 0; indice < datos.niveles.length; indice += 1) {
      for (const campo of CAMPOS_DEL_NIVEL) campos.push(`niveles.${indice}.${campo}`);
    }
    aplicarErroresDeCampos(formulario, resultado.error, campos);
  });

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="space-y-8">
      <div className="grid max-w-3xl gap-4 md:grid-cols-2">
        <CampoTexto
          control={formulario.control}
          nombre="nombre"
          etiqueta="Nombre del flujo"
          descripcion={`De 3 a ${LARGO_MAXIMO_DE_NOMBRE_DE_FLUJO} caracteres. No puede repetirse.`}
        />
        <CampoTexto
          control={formulario.control}
          nombre="prioridad"
          etiqueta="Prioridad"
          modoDeEntrada="numeric"
          descripcion={`De ${PRIORIDAD_MINIMA} a ${PRIORIDAD_MAXIMA}. Si una rendición cumple las condiciones de varios flujos, se aplica el de número mayor. Dos flujos activos no comparten prioridad.`}
        />
      </div>

      <section aria-labelledby="condiciones-del-flujo" className="max-w-3xl space-y-3">
        <div className="space-y-1">
          <h2 id="condiciones-del-flujo" className="text-lg font-semibold">
            Condiciones
          </h2>
          <p className="text-sm text-muted-foreground">
            Una rendición puede usar este flujo si cumple todas las condiciones elegidas. Sin
            condiciones, el flujo es general: vale para toda rendición.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <CampoSeleccion
            control={formulario.control}
            nombre="tipoUnidad"
            etiqueta="Tipo de unidad"
            descripcion="La unidad del responsable que rinde."
            opciones={OPCIONES_DE_TIPO}
            opcionVacia="Cualquiera"
          />
          <CampoSeleccion
            control={formulario.control}
            nombre="regionCodigo"
            etiqueta="Región"
            descripcion="La región de esa unidad."
            opciones={OPCIONES_DE_REGION}
            opcionVacia="Cualquiera"
          />
          <CampoTexto
            control={formulario.control}
            nombre="montoDesde"
            etiqueta="Monto desde"
            modoDeEntrada="numeric"
            descripcion="Total declarado de la rendición, en pesos e incluido. Opcional."
          />
          <CampoTexto
            control={formulario.control}
            nombre="montoHasta"
            etiqueta="Monto hasta"
            modoDeEntrada="numeric"
            descripcion="Incluido. Opcional."
          />
        </div>
      </section>

      <section aria-labelledby="niveles-del-flujo" className="max-w-3xl space-y-3">
        <div className="space-y-1">
          <h2 id="niveles-del-flujo" className="text-lg font-semibold">
            Niveles
          </h2>
          <p className="text-sm text-muted-foreground">
            La rendición pasa por los niveles en este orden. Cada uno lo resuelve una persona con el
            rol elegido, según el alcance. Van de {MINIMO_DE_NIVELES} a {MAXIMO_DE_NIVELES} niveles.
          </p>
        </div>
        <ol className="space-y-4">
          {niveles.fields.map((campo, indice) => (
            <li key={campo.id}>
              <fieldset className="space-y-4 rounded-lg border p-4">
                <legend className="px-1 font-medium">Nivel {indice + 1}</legend>
                <div className="grid gap-4 md:grid-cols-2">
                  <CampoTexto
                    control={formulario.control}
                    nombre={`niveles.${indice}.nombre`}
                    etiqueta="Nombre del nivel"
                    descripcion="Por ejemplo, «Revisión regional»."
                  />
                  <CampoSeleccion
                    control={formulario.control}
                    nombre={`niveles.${indice}.rolId`}
                    etiqueta="Rol que lo resuelve"
                    opciones={roles}
                    textoVacio="Elija el rol"
                  />
                  <CampoSeleccion
                    control={formulario.control}
                    nombre={`niveles.${indice}.alcance`}
                    etiqueta="Alcance"
                    descripcion={descripcionDelAlcance(valoresDeLosNiveles[indice]?.alcance)}
                    opciones={OPCIONES_DE_ALCANCE}
                  />
                  <CampoTexto
                    control={formulario.control}
                    nombre={`niveles.${indice}.plazoDiasHabiles`}
                    etiqueta="Plazo en días hábiles"
                    modoDeEntrada="numeric"
                    descripcion={`De 1 a ${PLAZO_MAXIMO_DE_NIVEL} días para resolver el nivel.`}
                  />
                </div>
                <Controller
                  control={formulario.control}
                  name={`niveles.${indice}.requiereFirma`}
                  render={({ field }) => (
                    <label className="flex min-h-11 w-fit cursor-pointer items-center gap-3 md:min-h-9">
                      <input
                        ref={field.ref}
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={field.value}
                        onChange={(evento) => field.onChange(evento.target.checked)}
                        onBlur={field.onBlur}
                      />
                      <span>Exige firma electrónica</span>
                    </label>
                  )}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={indice === 0}
                    onClick={() => niveles.move(indice, indice - 1)}
                    aria-label={`Subir el nivel ${indice + 1}`}
                  >
                    <ArrowUp aria-hidden />
                    Subir
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={indice === niveles.fields.length - 1}
                    onClick={() => niveles.move(indice, indice + 1)}
                    aria-label={`Bajar el nivel ${indice + 1}`}
                  >
                    <ArrowDown aria-hidden />
                    Bajar
                  </Button>
                  {niveles.fields.length > MINIMO_DE_NIVELES && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => niveles.remove(indice)}
                      aria-label={`Quitar el nivel ${indice + 1}`}
                    >
                      <Trash2 aria-hidden />
                      Quitar
                    </Button>
                  )}
                </div>
              </fieldset>
            </li>
          ))}
        </ol>
        {errorDeLosNiveles && (
          <p role="alert" className="text-sm text-destructive">
            {errorDeLosNiveles}
          </p>
        )}
        {niveles.fields.length < MAXIMO_DE_NIVELES && (
          <Button type="button" variant="outline" onClick={() => niveles.append(NIVEL_NUEVO)}>
            <Plus aria-hidden />
            Agregar nivel
          </Button>
        )}
      </section>

      <BotonEnviar enviando={formulario.formState.isSubmitting}>
        {flujo ? 'Guardar cambios' : 'Crear flujo'}
      </BotonEnviar>
    </form>
  );
}

'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { EstadoVacio } from '@/components/comunes/estado-vacio';
import {
  BotonEnviar,
  CampoAreaDeTexto,
  CampoSeleccion,
  CampoTexto,
} from '@/components/comunes/formulario';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  cantidadDeTarjetas,
  direccionDelPaso,
  esquemaDeAsignacion,
  esquemaDeTarjetasDeLaAsignacion,
  LARGO_MAXIMO_DEL_DETALLE,
  PASOS_DE_LA_ASIGNACION,
  type AsignacionEscrita,
  type AsignacionNueva,
  type NumeroDePaso,
} from '@/lib/asignaciones';
import { formatearMonto } from '@/lib/formato';
import { perteneceALaUnidadOSuperior } from '@/lib/traspasos';
import { cn } from '@/lib/utils';
import { LARGO_MINIMO_DE_MOTIVO } from '@/lib/validaciones';
import { confirmarAsignacion } from '@/server/acciones/asignaciones';
import type { DatosParaAsignar } from '@/server/consultas/asignaciones';
import type { ErrorDeRespuesta } from '@/server/errores';

import {
  ProveedorDeSeleccionDeTarjetas,
  TarjetasElegidas,
  useSeleccionDeTarjetas,
  type TarjetaElegida,
} from './seleccion-de-tarjetas';

/*
 * Asistente de una asignación nueva (D.1, D.2, D.4; RN-27 a RN-29): paso 1, las tarjetas; paso 2,
 * los datos; paso 3, la confirmación. El paso va en la URL, y lo elegido y lo escrito se guardan en
 * el proveedor del `layout.tsx` de la pantalla: se conservan al cambiar de página o de paso, y se
 * descartan al salir de la pantalla o al recargarla (docs/06-modulos-y-pantallas.md).
 */

type Origen = { valor: string; etiqueta: string };

type EstadoDelAsistente = {
  /** Unidad de origen de lo escrito: si cambia, lo escrito se descarta. */
  origenId: string | null;
  /** Lo escrito en el paso 2, o null si todavía no se completa. */
  datos: AsignacionEscrita | null;
  /** Rechazo del servidor al confirmar, que el paso 2 muestra junto a sus campos. */
  rechazo: ErrorDeRespuesta | null;
};

const SIN_DATOS: EstadoDelAsistente = { origenId: null, datos: null, rechazo: null };

const ContextoDelAsistente = createContext<{
  estado: EstadoDelAsistente;
  cambiar: (estado: EstadoDelAsistente) => void;
} | null>(null);

/** Guarda lo elegido y lo escrito mientras se recorre el asistente. Va en el `layout.tsx`. */
export function ProveedorDelAsistente({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<EstadoDelAsistente>(SIN_DATOS);
  return (
    <ProveedorDeSeleccionDeTarjetas>
      <ContextoDelAsistente value={{ estado, cambiar: setEstado }}>{children}</ContextoDelAsistente>
    </ProveedorDeSeleccionDeTarjetas>
  );
}

function useDatosDelAsistente(origenId: string) {
  const contexto = useContext(ContextoDelAsistente);
  if (!contexto) throw new Error('Falta ProveedorDelAsistente en la pantalla');
  const { estado, cambiar } = contexto;
  const vigente = estado.origenId === origenId;
  return {
    datos: vigente ? estado.datos : null,
    rechazo: vigente ? estado.rechazo : null,
    guardar: (datos: AsignacionEscrita, rechazo: ErrorDeRespuesta | null = null) =>
      cambiar({ origenId, datos, rechazo }),
    olvidarRechazo: () => {
      if (vigente && estado.rechazo) cambiar({ ...estado, rechazo: null });
    },
  };
}

/** Los tres pasos del asistente, con el actual marcado. */
export function PasosDeLaAsignacion({ actual }: { actual: NumeroDePaso }) {
  return (
    <ol aria-label="Pasos de la asignación" className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
      {PASOS_DE_LA_ASIGNACION.map((paso) => {
        const esActual = paso.numero === actual;
        return (
          <li
            key={paso.numero}
            aria-current={esActual ? 'step' : undefined}
            className={cn(
              'flex items-center gap-2',
              esActual ? 'font-medium text-foreground' : 'text-muted-foreground',
            )}
          >
            <span
              aria-hidden
              className={cn(
                'flex size-7 items-center justify-center rounded-full border text-xs',
                esActual && 'border-primary bg-primary text-primary-foreground',
                paso.numero < actual && 'border-primary text-primary',
              )}
            >
              {paso.numero}
            </span>
            <span>
              <span className="sr-only">Paso {paso.numero}: </span>
              {paso.titulo}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * La tarjeta que llega desde «Asignar» en su ficha: se marca una sola vez y se quita de la URL, para
 * que no vuelva a marcarse si la persona la desmarca. La URL la cambia el enrutador de Next.js, que
 * pide la página sin la tarjeta: nuqs descarta un cambio pedido mientras Next.js registra en el
 * historial la navegación que trajo a esta pantalla.
 */
export function PreseleccionDeTarjeta({
  origenId,
  tarjeta,
}: {
  origenId: string;
  tarjeta: TarjetaElegida;
}) {
  const { agregar } = useSeleccionDeTarjetas(origenId);
  const router = useRouter();
  const ruta = usePathname();
  const parametros = useSearchParams();
  const aplicada = useRef(false);
  useEffect(() => {
    if (aplicada.current) return;
    aplicada.current = true;
    agregar([tarjeta]);
    const sinLaTarjeta = new URLSearchParams(parametros.toString());
    sinLaTarjeta.delete('tarjeta');
    router.replace(`${ruta}?${sinLaTarjeta.toString()}`, { scroll: false });
  }, [agregar, tarjeta, router, ruta, parametros]);
  return null;
}

/** Paso 1: lo elegido y «Siguiente», que revisa que haya de 1 a 500 tarjetas. */
export function ContinuarConLosDatos({ origen }: { origen: Origen }) {
  const router = useRouter();
  const { elegidas } = useSeleccionDeTarjetas(origen.valor);
  const [intentado, setIntentado] = useState(false);
  const revision = esquemaDeTarjetasDeLaAsignacion.safeParse(
    elegidas.map((tarjeta) => ({ tarjetaId: tarjeta.id, beneficiario: '' })),
  );
  const problema = revision.success ? null : (revision.error.issues[0]?.message ?? null);
  return (
    <div className="max-w-2xl space-y-4">
      <TarjetasElegidas origen={origen} mensajeDeError={intentado ? problema : null} />
      <Button
        type="button"
        onClick={() => {
          setIntentado(true);
          if (!problema) router.push(direccionDelPaso(2, origen.valor));
        }}
      >
        Siguiente: datos de la asignación
      </Button>
    </div>
  );
}

/** Lo elegido se perdió, por ejemplo al recargar la página: se vuelve al paso 1. */
function SinTarjetas({ origenId }: { origenId: string }) {
  return (
    <EstadoVacio
      titulo="Todavía no elige tarjetas"
      descripcion="Lo elegido se descarta al recargar la página o al salir de ella. Elija las tarjetas en el paso 1."
    >
      <Button asChild>
        <Link href={direccionDelPaso(1, origenId)}>Elegir tarjetas</Link>
      </Button>
    </EstadoVacio>
  );
}

/** Lo elegido en el paso 1, sin cambiarlo: para cambiarlo se vuelve a ese paso. */
function ResumenDeLaSeleccion({
  origen,
  elegidas,
}: {
  origen: Origen;
  elegidas: readonly TarjetaElegida[];
}) {
  const montoTotal = elegidas.reduce((suma, tarjeta) => suma + tarjeta.montoInicial, 0);
  return (
    <p className="max-w-2xl text-sm text-muted-foreground">
      {cantidadDeTarjetas(elegidas.length)} de {origen.etiqueta}, por un monto asignado total de{' '}
      {formatearMonto(montoTotal)}.
    </p>
  );
}

const CAMPOS_DE_LOS_DATOS = [
  'centroId',
  'responsableId',
  'finalidadId',
  'finalidadDetalle',
] as const;

/** El error es de un campo del paso 2: un dato de la asignación o el beneficiario de una tarjeta. */
function esCampoDeLosDatos(campo: string): boolean {
  return (
    (CAMPOS_DE_LOS_DATOS as readonly string[]).includes(campo) ||
    /^tarjetas\.\d+\.beneficiario$/.test(campo)
  );
}

/** Paso 2: centro de responsabilidad, responsable, finalidad, detalle y beneficiarios. */
export function DatosDeLaAsignacion({ opciones }: { opciones: DatosParaAsignar }) {
  const { elegidas } = useSeleccionDeTarjetas(opciones.origen.valor);
  if (elegidas.length === 0) return <SinTarjetas origenId={opciones.origen.valor} />;
  if (opciones.centros.length === 0) {
    return (
      <EstadoVacio
        titulo="No hay centros de responsabilidad para esta unidad"
        descripcion="La unidad de origen y las que dependen de ella no tienen centros de responsabilidad activos a su cargo. Pida al administrador que cree uno, o elija otra unidad de origen."
      >
        <Button asChild variant="outline">
          <Link href={direccionDelPaso(1, opciones.origen.valor)}>Volver a las tarjetas</Link>
        </Button>
      </EstadoVacio>
    );
  }
  return (
    <div className="space-y-5">
      <ResumenDeLaSeleccion origen={opciones.origen} elegidas={elegidas} />
      <FormularioDeLosDatos opciones={opciones} elegidas={elegidas} />
    </div>
  );
}

function FormularioDeLosDatos({
  opciones,
  elegidas,
}: {
  opciones: DatosParaAsignar;
  elegidas: readonly TarjetaElegida[];
}) {
  const router = useRouter();
  const origen = opciones.origen;
  const { datos, rechazo, guardar, olvidarRechazo } = useDatosDelAsistente(origen.valor);
  const [unicoCentro] = opciones.centros.length === 1 ? opciones.centros : [];
  const formulario = useForm<AsignacionEscrita, unknown, AsignacionNueva>({
    resolver: zodResolver(esquemaDeAsignacion),
    defaultValues: {
      centroId: datos?.centroId ?? unicoCentro?.valor ?? '',
      responsableId: datos?.responsableId ?? '',
      finalidadId: datos?.finalidadId ?? '',
      finalidadDetalle: datos?.finalidadDetalle ?? '',
      tarjetas: elegidas.map((tarjeta) => ({
        tarjetaId: tarjeta.id,
        beneficiario:
          datos?.tarjetas.find((escrita) => escrita.tarjetaId === tarjeta.id)?.beneficiario ?? '',
      })),
    },
  });
  const campos = useMemo(
    () => [
      ...CAMPOS_DE_LOS_DATOS,
      ...elegidas.map((_, indice) => `tarjetas.${indice}.beneficiario` as const),
    ],
    [elegidas],
  );

  // Lo que rechazó el servidor al confirmar: cada error junto a su campo.
  useEffect(() => {
    if (!rechazo) return;
    aplicarErroresDeCampos(formulario, rechazo, campos);
    olvidarRechazo();
  }, [rechazo, formulario, campos, olvidarRechazo]);

  const centroId = useWatch({ control: formulario.control, name: 'centroId' });
  const responsableId = useWatch({ control: formulario.control, name: 'responsableId' });
  const finalidadId = useWatch({ control: formulario.control, name: 'finalidadId' });
  const centro = opciones.centros.find((opcion) => opcion.valor === centroId) ?? null;
  const responsables = useMemo(
    () =>
      centro
        ? opciones.personas
            .filter((persona) => perteneceALaUnidadOSuperior(persona.ruta, centro.unidad.ruta))
            .map(({ valor, etiqueta }) => ({ valor, etiqueta }))
        : [],
    [centro, opciones.personas],
  );
  // Al cambiar el centro, el responsable elegido puede dejar de corresponder: se quita.
  useEffect(() => {
    if (responsableId && !responsables.some((persona) => persona.valor === responsableId)) {
      formulario.setValue('responsableId', '');
    }
  }, [responsableId, responsables, formulario]);
  const exigeDetalle = opciones.finalidades.some(
    (finalidad) => finalidad.valor === finalidadId && finalidad.exigeDetalle,
  );

  const continuar = formulario.handleSubmit((valores) => {
    // Con «Otro», el detalle es obligatorio: el servidor lo revisa también (supuesto de T3.2).
    if (exigeDetalle && valores.finalidadDetalle.length < LARGO_MINIMO_DE_MOTIVO) {
      formulario.setError(
        'finalidadDetalle',
        {
          message:
            valores.finalidadDetalle === ''
              ? 'Con la finalidad «Otro», escriba el detalle.'
              : `El detalle debe tener al menos ${LARGO_MINIMO_DE_MOTIVO} caracteres.`,
        },
        { shouldFocus: true },
      );
      return;
    }
    guardar(valores);
    router.push(direccionDelPaso(3, origen.valor));
  });

  return (
    <form onSubmit={(evento) => void continuar(evento)} noValidate className="max-w-2xl space-y-5">
      <CampoSeleccion
        control={formulario.control}
        nombre="centroId"
        etiqueta="Centro de responsabilidad"
        descripcion="Centro de la unidad de origen o de una unidad que dependa de ella. Las tarjetas quedan en custodia de la unidad del centro."
        opciones={opciones.centros.map(({ valor, etiqueta }) => ({ valor, etiqueta }))}
      />
      <CampoSeleccion
        control={formulario.control}
        nombre="responsableId"
        etiqueta="Responsable"
        descripcion={
          centro
            ? 'Persona de la unidad del centro de responsabilidad, o de una unidad superior, que responde por las tarjetas.'
            : 'Elija primero el centro de responsabilidad.'
        }
        opciones={responsables}
      />
      <CampoSeleccion
        control={formulario.control}
        nombre="finalidadId"
        etiqueta="Finalidad"
        descripcion="Para qué se asignan las tarjetas."
        opciones={opciones.finalidades.map(({ valor, etiqueta }) => ({ valor, etiqueta }))}
      />
      <CampoAreaDeTexto
        control={formulario.control}
        nombre="finalidadDetalle"
        etiqueta={exigeDetalle ? 'Detalle de la finalidad' : 'Detalle de la finalidad (opcional)'}
        descripcion={`${
          exigeDetalle
            ? `Con esta finalidad, explique para qué se asignan: al menos ${LARGO_MINIMO_DE_MOTIVO} caracteres.`
            : `Hasta ${LARGO_MAXIMO_DEL_DETALLE} caracteres.`
        } No escriba nombres ni RUN de niños, niñas o adolescentes: use su código interno.`}
        largoMaximo={LARGO_MAXIMO_DEL_DETALLE}
      />
      <fieldset className="space-y-3">
        <legend className="font-medium">Beneficiario de cada tarjeta (opcional)</legend>
        <p className="text-sm text-muted-foreground">
          Si la tarjeta es para un niño, niña o adolescente, escriba solo su código interno, como
          NNA-000123. No escriba su nombre ni su RUN.
        </p>
        <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          {elegidas.map((tarjeta, indice) => (
            <CampoTexto
              key={tarjeta.id}
              control={formulario.control}
              nombre={`tarjetas.${indice}.beneficiario` as const}
              etiqueta={tarjeta.identificador}
              autoComplete="off"
            />
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            guardar(formulario.getValues());
            router.push(direccionDelPaso(1, origen.valor));
          }}
        >
          Volver a las tarjetas
        </Button>
        <BotonEnviar enviando={false}>Siguiente: confirmación</BotonEnviar>
      </div>
    </form>
  );
}

/** Paso 3: el resumen de la asignación y «Confirmar asignación». */
export function ConfirmacionDeLaAsignacion({ opciones }: { opciones: DatosParaAsignar }) {
  const origen = opciones.origen;
  const { elegidas } = useSeleccionDeTarjetas(origen.valor);
  const { datos } = useDatosDelAsistente(origen.valor);
  if (elegidas.length === 0) return <SinTarjetas origenId={origen.valor} />;
  if (!datos) {
    return (
      <EstadoVacio
        titulo="Faltan los datos de la asignación"
        descripcion="Complete el centro de responsabilidad, el responsable y la finalidad en el paso 2."
      >
        <Button asChild>
          <Link href={direccionDelPaso(2, origen.valor)}>Completar los datos</Link>
        </Button>
      </EstadoVacio>
    );
  }
  return <Confirmacion opciones={opciones} elegidas={elegidas} datos={datos} />;
}

function Confirmacion({
  opciones,
  elegidas,
  datos,
}: {
  opciones: DatosParaAsignar;
  elegidas: readonly TarjetaElegida[];
  datos: AsignacionEscrita;
}) {
  const router = useRouter();
  const origen = opciones.origen;
  const { guardar } = useDatosDelAsistente(origen.valor);
  const [enviando, setEnviando] = useState(false);
  const [rechazo, setRechazo] = useState<string | null>(null);

  const centro = opciones.centros.find((opcion) => opcion.valor === datos.centroId);
  const responsable = opciones.personas.find((persona) => persona.valor === datos.responsableId);
  const finalidad = opciones.finalidades.find((opcion) => opcion.valor === datos.finalidadId);
  const beneficiarioDe = new Map(
    datos.tarjetas.map((tarjeta) => [tarjeta.tarjetaId, tarjeta.beneficiario]),
  );
  const entrada: AsignacionEscrita = {
    ...datos,
    tarjetas: elegidas.map((tarjeta) => ({
      tarjetaId: tarjeta.id,
      beneficiario: beneficiarioDe.get(tarjeta.id) ?? '',
    })),
  };
  const montoTotal = elegidas.reduce((suma, tarjeta) => suma + tarjeta.montoInicial, 0);

  async function confirmar() {
    setEnviando(true);
    setRechazo(null);
    const resultado = await confirmarAsignacion(entrada);
    if (resultado.ok) {
      toast.success(
        `Se registró la asignación ${resultado.datos.folio} con ${cantidadDeTarjetas(resultado.datos.tarjetas)}.`,
      );
      router.push(`/asignaciones/${resultado.datos.id}`);
      return;
    }
    setEnviando(false);
    const { error } = resultado;
    // Un dato del paso 2 que el servidor rechaza se corrige allí, junto a su campo.
    if (Object.keys(error.campos ?? {}).some(esCampoDeLosDatos)) {
      guardar(entrada, error);
      router.push(direccionDelPaso(2, origen.valor));
      return;
    }
    setRechazo(
      error.campos?.tarjetas?.[0] ??
        (error.tipo === 'ERROR_INTERNO'
          ? `${error.mensaje} Código: ${error.codigo}.`
          : error.mensaje),
    );
  }

  return (
    <div className="space-y-6">
      <dl className="grid max-w-3xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-muted-foreground">Unidad de origen</dt>
        <dd className="min-w-0 [overflow-wrap:anywhere]">{origen.etiqueta}</dd>
        <dt className="text-muted-foreground">Centro de responsabilidad</dt>
        <dd className="min-w-0 [overflow-wrap:anywhere]">{centro?.etiqueta ?? '—'}</dd>
        <dt className="text-muted-foreground">Unidad de destino</dt>
        <dd className="min-w-0 [overflow-wrap:anywhere]">{centro?.unidad.etiqueta ?? '—'}</dd>
        <dt className="text-muted-foreground">Responsable</dt>
        <dd className="min-w-0 [overflow-wrap:anywhere]">{responsable?.etiqueta ?? '—'}</dd>
        <dt className="text-muted-foreground">Finalidad</dt>
        <dd className="min-w-0 [overflow-wrap:anywhere]">{finalidad?.etiqueta ?? '—'}</dd>
        <dt className="text-muted-foreground">Detalle de la finalidad</dt>
        <dd className="min-w-0 whitespace-pre-line [overflow-wrap:anywhere]">
          {datos.finalidadDetalle || '—'}
        </dd>
      </dl>

      <section aria-labelledby="tarjetas-por-asignar" className="space-y-3">
        <h3 id="tarjetas-por-asignar" className="font-semibold">
          Tarjetas por asignar
        </h3>
        <p className="max-w-3xl text-sm text-muted-foreground">
          {cantidadDeTarjetas(elegidas.length)}, por un monto asignado total de{' '}
          {formatearMonto(montoTotal)}. Al confirmar, pasan a «Asignada» y quedan en custodia de la
          unidad del centro de responsabilidad.
        </p>
        <div className="max-w-3xl rounded-lg border">
          <Table aria-label="Tarjetas por asignar">
            <TableHeader>
              <TableRow>
                <TableHead className="sticky left-0 z-10 bg-background">Identificador</TableHead>
                <TableHead>Beneficiario</TableHead>
                <TableHead className="text-right">Monto asignado</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {elegidas.map((tarjeta) => (
                <TableRow key={tarjeta.id}>
                  <TableCell className="sticky left-0 max-w-40 bg-background font-medium whitespace-normal sm:max-w-none">
                    <span className="break-all">{tarjeta.identificador}</span>
                  </TableCell>
                  <TableCell>
                    {beneficiarioDe.get(tarjeta.id) || (
                      <span className="text-muted-foreground">No corresponde</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatearMonto(tarjeta.montoInicial)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell className="sticky left-0 bg-muted font-medium">Total</TableCell>
                <TableCell />
                <TableCell className="text-right font-medium tabular-nums">
                  {formatearMonto(montoTotal)}
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      </section>

      {rechazo && (
        <p
          role="alert"
          className="max-w-3xl rounded-lg border border-destructive/40 p-3 text-sm text-destructive"
        >
          {rechazo}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={enviando}
          onClick={() => router.push(direccionDelPaso(2, origen.valor))}
        >
          Volver a los datos
        </Button>
        <Button
          type="button"
          disabled={enviando}
          aria-busy={enviando}
          onClick={() => void confirmar()}
        >
          {enviando ? 'Confirmando…' : 'Confirmar asignación'}
        </Button>
      </div>
    </div>
  );
}

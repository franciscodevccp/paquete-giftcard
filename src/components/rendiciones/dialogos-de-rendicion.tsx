'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import {
  Controller,
  useForm,
  useWatch,
  type FieldValues,
  type UseFormReturn,
} from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { DialogoConFormulario } from '@/components/comunes/dialogo-con-formulario';
import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { CampoAreaDeTexto, CampoSeleccion, CampoTexto } from '@/components/comunes/formulario';
import { Button } from '@/components/ui/button';
import { FieldError, FieldLegend, FieldSet } from '@/components/ui/field';
import { formatearFechaCalendario, formatearMonto } from '@/lib/formato';
import {
  cantidadDeGastos,
  esquemaDeAnulacionDeRendicion,
  esquemaDeGastoNuevo,
  esquemaDeGastoQuitado,
  formularioDeEnvioDeRendicion,
  LARGO_MAXIMO_DE_DESCRIPCION,
  TIPOS_DE_DOCUMENTO,
  ultimoDiaDeUtilizacion,
  type LimitesDeLaFecha,
  type TipoDeDocumento,
  type TipoDeRendicion,
} from '@/lib/rendiciones';
import { mensajeDeSaldoInsuficiente, saldoQueAdmite } from '@/lib/saldos';
import { aFechaSinHora, aTextoDeDia, leerMonto } from '@/lib/tarjetas';
import { cn } from '@/lib/utils';
import { LARGO_MAXIMO_DE_MOTIVO } from '@/lib/validaciones';
import {
  agregarGasto,
  anularRendicion,
  crearRendicion,
  editarGasto,
  enviarRendicion,
  quitarGasto,
} from '@/server/acciones/rendiciones';

/*
 * Diálogos de la rendición de gastos (E.1 a E.3, E.8; RN-36 a RN-38, RN-40, RN-43 a RN-46). Validan
 * solo sus campos: la rendición o el gasto, y su versión, los agrega el envío desde la pantalla que
 * se está viendo, y la acción vuelve a validar todo con el esquema completo y el saldo vigente.
 */

const formularioDeGasto = esquemaDeGastoNuevo.omit({ rendicionId: true });
const formularioDeMotivo = esquemaDeGastoQuitado.pick({ motivo: true });

type DatosDelGasto = z.input<typeof formularioDeGasto>;
type GastoValidado = z.output<typeof formularioDeGasto>;
type DatosDelMotivo = z.input<typeof formularioDeMotivo>;
type MotivoValidado = z.output<typeof formularioDeMotivo>;

const CAMPOS_DEL_GASTO = [
  'fechaUtilizacion',
  'descripcion',
  'categoriaId',
  'monto',
  'tipoDocumento',
  'numeroDocumento',
] as const;

const OPCIONES_DE_TIPO = (Object.keys(TIPOS_DE_DOCUMENTO) as TipoDeDocumento[]).map((codigo) => ({
  valor: codigo,
  etiqueta: TIPOS_DE_DOCUMENTO[codigo],
}));

type Opcion = { valor: string; etiqueta: string };

/** Abre y cierra el diálogo; al terminar, lo limpia y vuelve a leer la pantalla. */
function useDialogo<D extends FieldValues, S>(
  formulario: UseFormReturn<D, unknown, S>,
  inicial: D,
) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const enviando = formulario.formState.isSubmitting;
  return {
    abierto,
    enviando,
    /** Cierra el diálogo y vuelve a leer la página, o abre `destino` si se indica. */
    cerrar(destino?: string) {
      setAbierto(false);
      formulario.reset(inicial);
      if (destino) router.push(destino);
      else router.refresh();
    },
    cambiarApertura(valor: boolean) {
      if (enviando) return;
      setAbierto(valor);
      if (!valor) formulario.reset(inicial);
    },
  };
}

/** «Crear rendición» (E.1, RN-32): crea el borrador de la tarjeta y abre su detalle. */
export function CrearRendicion({ tarjeta }: { tarjeta: { id: string; identificador: string } }) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);
  async function crear() {
    setEnviando(true);
    const resultado = await crearRendicion({ tarjetaId: tarjeta.id });
    if (!resultado.ok) {
      setEnviando(false);
      toast.error(
        resultado.error.tipo === 'ERROR_INTERNO'
          ? `${resultado.error.mensaje} Código: ${resultado.error.codigo}.`
          : resultado.error.mensaje,
      );
      router.refresh();
      return;
    }
    toast.success(`Se creó la rendición ${resultado.datos.folio}. Agregue sus gastos.`);
    router.push(`/rendiciones/${resultado.datos.id}`);
  }
  return (
    <Button
      type="button"
      className="min-h-11 sm:min-h-9"
      disabled={enviando}
      aria-label={`Crear rendición de la tarjeta ${tarjeta.identificador}`}
      onClick={() => void crear()}
    >
      {enviando ? 'Creando…' : 'Crear rendición'}
    </Button>
  );
}

/** El período que admite la fecha de utilización, en palabras (RN-36). */
function periodoDeLaFecha(limites: LimitesDeLaFecha): string {
  const dia = (texto: string) => formatearFechaCalendario(aFechaSinHora(texto));
  const ultimo = ultimoDiaDeUtilizacion(limites);
  const hasta =
    ultimo === limites.hoy ? `hoy, ${dia(ultimo)}` : `el ${dia(ultimo)}, su vencimiento`;
  return `Desde la entrega de la tarjeta, el ${dia(limites.entrega)}, hasta ${hasta}.`;
}

/**
 * RN-37 y RN-38, en línea: el saldo disponible que admite el gasto y cuánto quedaría con el monto
 * escrito, o el aviso si lo supera. El servidor lo vuelve a comprobar al guardar.
 */
function SaldoDelGasto({
  formulario,
  saldo,
}: {
  formulario: UseFormReturn<DatosDelGasto, unknown, GastoValidado>;
  saldo: number;
}) {
  const escrito = useWatch({ control: formulario.control, name: 'monto' });
  const monto = typeof escrito === 'string' ? leerMonto(escrito) : null;
  const queda = monto === null || monto === 0 ? null : saldo - monto;
  return (
    <div aria-live="polite" className="space-y-1 rounded-md border bg-muted/40 p-3 text-sm">
      <p>
        Saldo disponible de la tarjeta:{' '}
        <span className="font-medium tabular-nums">{formatearMonto(saldo)}</span>
      </p>
      {queda !== null &&
        (queda >= 0 ? (
          <p className="text-muted-foreground">
            Con este gasto quedarían <span className="tabular-nums">{formatearMonto(queda)}</span>.
          </p>
        ) : (
          <p className="font-medium text-destructive">{mensajeDeSaldoInsuficiente(saldo)}</p>
        ))}
    </div>
  );
}

/** Rechaza en el navegador un monto que supera el saldo (RN-37), con el mensaje del servidor. */
function superaElSaldo(
  formulario: UseFormReturn<DatosDelGasto, unknown, GastoValidado>,
  monto: number,
  saldo: number,
): boolean {
  if (monto <= saldo) return false;
  formulario.setError(
    'monto',
    { message: mensajeDeSaldoInsuficiente(saldo) },
    { shouldFocus: true },
  );
  return true;
}

function CamposDelGasto({
  formulario,
  categorias,
  limites,
  saldo,
}: {
  formulario: UseFormReturn<DatosDelGasto, unknown, GastoValidado>;
  categorias: readonly Opcion[];
  limites: LimitesDeLaFecha;
  /** El saldo disponible que admite el gasto (RN-37). */
  saldo: number;
}) {
  return (
    <>
      <CampoTexto
        control={formulario.control}
        nombre="fechaUtilizacion"
        etiqueta="Fecha de utilización"
        tipo="date"
        descripcion={periodoDeLaFecha(limites)}
      />
      <CampoAreaDeTexto
        control={formulario.control}
        nombre="descripcion"
        etiqueta="Descripción"
        descripcion="Qué se compró y para qué. No escriba nombres ni RUN de niños, niñas o adolescentes."
        largoMaximo={LARGO_MAXIMO_DE_DESCRIPCION}
      />
      <CampoSeleccion
        control={formulario.control}
        nombre="categoriaId"
        etiqueta="Categoría"
        opciones={categorias}
      />
      <CampoTexto
        control={formulario.control}
        nombre="monto"
        etiqueta="Monto"
        modoDeEntrada="numeric"
        descripcion="En pesos, sin decimales: por ejemplo 12500 o 12.500."
      />
      <SaldoDelGasto formulario={formulario} saldo={saldo} />
      <CampoSeleccion
        control={formulario.control}
        nombre="tipoDocumento"
        etiqueta="Tipo de documento"
        opciones={OPCIONES_DE_TIPO}
      />
      <CampoTexto
        control={formulario.control}
        nombre="numeroDocumento"
        etiqueta="Número de documento"
        descripcion="Opcional: el número de la boleta, la factura o el comprobante."
      />
    </>
  );
}

/**
 * «Agregar gasto» (E.1 a E.3, E.8): los datos del gasto, validados también en el servidor (RN-36,
 * RN-37). Al guardarlo, abre la página del gasto para adjuntar sus respaldos (E.4, O.5).
 */
export function AgregarGasto({
  rendicion,
  categorias,
  limites,
  saldo,
}: {
  rendicion: { id: string; folio: string };
  categorias: readonly Opcion[];
  limites: LimitesDeLaFecha;
  /** El saldo disponible de la tarjeta (RN-69). */
  saldo: number;
}) {
  const inicial: DatosDelGasto = {
    fechaUtilizacion: '',
    descripcion: '',
    categoriaId: '',
    monto: '',
    tipoDocumento: 'BOLETA',
    numeroDocumento: '',
  };
  const formulario = useForm<DatosDelGasto, unknown, GastoValidado>({
    resolver: zodResolver(formularioDeGasto),
    defaultValues: inicial,
  });
  const dialogo = useDialogo(formulario, inicial);
  const enviar = formulario.handleSubmit(async (datos) => {
    if (superaElSaldo(formulario, datos.monto, saldo)) return;
    const resultado = await agregarGasto({ ...datos, rendicionId: rendicion.id });
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, CAMPOS_DEL_GASTO);
      return;
    }
    toast.success(
      `Se agregó el gasto de ${formatearMonto(datos.monto)} a la rendición ${rendicion.folio}.`,
    );
    // Sigue en la página del gasto, para adjuntar sus respaldos (E.4, O.5).
    dialogo.cerrar(`/rendiciones/${rendicion.id}/gastos/${resultado.datos.id}`);
  });
  return (
    <DialogoConFormulario
      boton="Agregar gasto"
      titulo={`Agregar un gasto a la rendición ${rendicion.folio}`}
      descripcion="Registre cada compra hecha con la tarjeta."
      abierto={dialogo.abierto}
      cambiarApertura={dialogo.cambiarApertura}
      enviar={enviar}
      enviando={dialogo.enviando}
      textoEnviar="Agregar gasto"
      textoEnviando="Agregando…"
    >
      <CamposDelGasto
        formulario={formulario}
        categorias={categorias}
        limites={limites}
        saldo={saldo}
      />
    </DialogoConFormulario>
  );
}

export type GastoParaEditar = {
  id: string;
  version: number;
  fechaUtilizacion: Date;
  descripcion: string;
  categoria: { id: string; nombre: string };
  monto: number;
  tipoDocumento: TipoDeDocumento;
  numeroDocumento: string | null;
};

/**
 * «Editar» un gasto del borrador (RN-40). Una categoría ya desactivada se conserva. El monto nuevo
 * admite el saldo disponible más el monto anterior del gasto (RN-37).
 */
export function EditarGasto({
  gasto,
  categorias,
  limites,
  saldo,
}: {
  gasto: GastoParaEditar;
  categorias: readonly Opcion[];
  limites: LimitesDeLaFecha;
  /** El saldo disponible de la tarjeta (RN-69): el gasto admite además su monto anterior. */
  saldo: number;
}) {
  const admite = saldoQueAdmite(saldo, gasto.monto);
  const inicial: DatosDelGasto = {
    fechaUtilizacion: aTextoDeDia(gasto.fechaUtilizacion),
    descripcion: gasto.descripcion,
    categoriaId: gasto.categoria.id,
    monto: String(gasto.monto),
    tipoDocumento: gasto.tipoDocumento,
    numeroDocumento: gasto.numeroDocumento ?? '',
  };
  const opciones = categorias.some((opcion) => opcion.valor === gasto.categoria.id)
    ? categorias
    : [
        ...categorias,
        { valor: gasto.categoria.id, etiqueta: `${gasto.categoria.nombre} (desactivada)` },
      ];
  const formulario = useForm<DatosDelGasto, unknown, GastoValidado>({
    resolver: zodResolver(formularioDeGasto),
    defaultValues: inicial,
  });
  const dialogo = useDialogo(formulario, inicial);
  const enviar = formulario.handleSubmit(async (datos) => {
    if (superaElSaldo(formulario, datos.monto, admite)) return;
    const resultado = await editarGasto({ ...datos, gastoId: gasto.id, version: gasto.version });
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, CAMPOS_DEL_GASTO);
      return;
    }
    toast.success('Se guardaron los cambios del gasto.');
    dialogo.cerrar();
  });
  return (
    <DialogoConFormulario
      boton="Editar"
      titulo="Editar el gasto"
      descripcion={`Gasto de ${formatearMonto(gasto.monto)} del ${formatearFechaCalendario(gasto.fechaUtilizacion)}.`}
      abierto={dialogo.abierto}
      cambiarApertura={dialogo.cambiarApertura}
      enviar={enviar}
      enviando={dialogo.enviando}
      textoEnviar="Guardar cambios"
      textoEnviando="Guardando…"
    >
      <CamposDelGasto
        formulario={formulario}
        categorias={opciones}
        limites={limites}
        saldo={admite}
      />
    </DialogoConFormulario>
  );
}

/** «Quitar» un gasto del borrador (RN-40): una anulación lógica, con motivo. */
export function QuitarGasto({
  gasto,
  folio,
}: {
  gasto: { id: string; version: number; monto: number; fechaUtilizacion: Date };
  folio: string;
}) {
  const inicial: DatosDelMotivo = { motivo: '' };
  const formulario = useForm<DatosDelMotivo, unknown, MotivoValidado>({
    resolver: zodResolver(formularioDeMotivo),
    defaultValues: inicial,
  });
  const dialogo = useDialogo(formulario, inicial);
  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await quitarGasto({ ...datos, gastoId: gasto.id, version: gasto.version });
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, ['motivo']);
      return;
    }
    toast.success(`Se quitó el gasto de ${formatearMonto(gasto.monto)} de la rendición ${folio}.`);
    dialogo.cerrar();
  });
  return (
    <DialogoConFormulario
      boton="Quitar"
      titulo="Quitar el gasto"
      descripcion={`El gasto de ${formatearMonto(gasto.monto)} del ${formatearFechaCalendario(gasto.fechaUtilizacion)} queda anulado en la rendición y deja de sumar. No se puede deshacer.`}
      abierto={dialogo.abierto}
      cambiarApertura={dialogo.cambiarApertura}
      enviar={enviar}
      enviando={dialogo.enviando}
      textoEnviar="Quitar gasto"
      textoEnviando="Quitando…"
      destructiva
    >
      <CampoAreaDeTexto
        control={formulario.control}
        nombre="motivo"
        etiqueta="Motivo"
        descripcion="Por qué se quita: al menos 10 caracteres."
        largoMaximo={LARGO_MAXIMO_DE_MOTIVO}
      />
    </DialogoConFormulario>
  );
}

const formularioDeAnulacion = esquemaDeAnulacionDeRendicion.pick({ motivo: true });

/** «Anular» la rendición en borrador: con motivo, y sus gastos quedan anulados con ella. */
export function AnularRendicion({
  rendicion,
}: {
  rendicion: { id: string; folio: string; version: number; gastos: number };
}) {
  const inicial: DatosDelMotivo = { motivo: '' };
  const formulario = useForm<DatosDelMotivo, unknown, MotivoValidado>({
    resolver: zodResolver(formularioDeAnulacion),
    defaultValues: inicial,
  });
  const dialogo = useDialogo(formulario, inicial);
  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await anularRendicion({
      ...datos,
      rendicionId: rendicion.id,
      version: rendicion.version,
    });
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, ['motivo']);
      return;
    }
    toast.success(`Se anuló la rendición ${rendicion.folio}.`);
    dialogo.cerrar();
  });
  const gastos =
    rendicion.gastos === 0
      ? 'No tiene gastos.'
      : rendicion.gastos === 1
        ? 'Su gasto queda anulado con ella.'
        : `Sus ${rendicion.gastos} gastos quedan anulados con ella.`;
  return (
    <DialogoConFormulario
      boton="Anular"
      titulo={`Anular la rendición ${rendicion.folio}`}
      descripcion={`${gastos} La tarjeta podrá tener otra rendición. No se puede deshacer.`}
      abierto={dialogo.abierto}
      cambiarApertura={dialogo.cambiarApertura}
      enviar={enviar}
      enviando={dialogo.enviando}
      textoEnviar="Anular rendición"
      textoEnviando="Anulando…"
      destructiva
    >
      <CampoAreaDeTexto
        control={formulario.control}
        nombre="motivo"
        etiqueta="Motivo"
        descripcion="Por qué se anula: al menos 10 caracteres."
        largoMaximo={LARGO_MAXIMO_DE_MOTIVO}
      />
    </DialogoConFormulario>
  );
}

type DatosDelEnvio = z.input<typeof formularioDeEnvioDeRendicion>;
type EnvioValidado = z.output<typeof formularioDeEnvioDeRendicion>;

/** Lo que significa cada tipo de rendición, en el diálogo (RN-44, S-06). */
const SIGNIFICADO_DEL_TIPO: Record<TipoDeRendicion, string> = {
  PARCIAL: 'Rinde los gastos hasta hoy. La tarjeta admite nuevas rendiciones.',
  FINAL: 'Cierra el uso de la tarjeta: no se registrarán más gastos con ella.',
};

/**
 * «Enviar a revisión» (RN-43 a RN-46): parcial o final, y la final con su saldo no utilizado y la
 * declaración de que no habrá más gastos. Al enviarla, la rendición queda «En revisión» y ya no se
 * edita.
 */
export function EnviarRendicion({
  rendicion,
  permiteParcial,
}: {
  rendicion: {
    id: string;
    folio: string;
    version: number;
    gastos: number;
    total: number;
    /** El saldo disponible de la tarjeta, que la final declara como no utilizado. */
    saldoDisponible: number;
  };
  permiteParcial: boolean;
}) {
  const prefijo = useId();
  const tipos: TipoDeRendicion[] = permiteParcial ? ['PARCIAL', 'FINAL'] : ['FINAL'];
  const inicial: DatosDelEnvio = { tipo: tipos[0] ?? 'FINAL', sinMasGastos: false };
  const formulario = useForm<DatosDelEnvio, unknown, EnvioValidado>({
    resolver: zodResolver(formularioDeEnvioDeRendicion),
    defaultValues: inicial,
  });
  const dialogo = useDialogo(formulario, inicial);
  const tipo = useWatch({ control: formulario.control, name: 'tipo' });
  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await enviarRendicion({
      ...datos,
      rendicionId: rendicion.id,
      version: rendicion.version,
    });
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, ['tipo', 'sinMasGastos']);
      return;
    }
    toast.success(
      `Se envió a revisión la rendición ${rendicion.folio}. Quedó en el nivel ${resultado.datos.nivel}.`,
    );
    dialogo.cerrar();
  });
  return (
    <DialogoConFormulario
      boton="Enviar a revisión"
      titulo={`Enviar a revisión la rendición ${rendicion.folio}`}
      descripcion={`Se envían ${cantidadDeGastos(rendicion.gastos)} por ${formatearMonto(rendicion.total)}. Después de enviarla, la rendición queda «En revisión» y ya no se edita.`}
      abierto={dialogo.abierto}
      cambiarApertura={dialogo.cambiarApertura}
      enviar={enviar}
      enviando={dialogo.enviando}
      textoEnviar="Enviar a revisión"
      textoEnviando="Enviando…"
    >
      <Controller
        control={formulario.control}
        name="tipo"
        render={({ field, fieldState }) => (
          <FieldSet data-invalid={fieldState.invalid}>
            <FieldLegend variant="label">Tipo de rendición</FieldLegend>
            {!permiteParcial && (
              <p className="text-sm text-muted-foreground">
                La plataforma admite solo rendiciones finales.
              </p>
            )}
            <div className="grid gap-2">
              {tipos.map((codigo, indice) => {
                const elegido = field.value === codigo;
                return (
                  <label
                    key={codigo}
                    className={cn(
                      'flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
                      elegido && 'border-primary bg-muted/50',
                    )}
                  >
                    <input
                      type="radio"
                      name={`${prefijo}-${field.name}`}
                      value={codigo}
                      checked={elegido}
                      onChange={() => field.onChange(codigo)}
                      onBlur={field.onBlur}
                      ref={indice === 0 ? field.ref : undefined}
                      className="mt-1 size-4 accent-primary"
                    />
                    <span className="min-w-0 space-y-1">
                      <span className="block text-sm font-medium">
                        {codigo === 'PARCIAL' ? 'Parcial' : 'Final'}
                      </span>
                      <span className="block text-sm text-muted-foreground">
                        {SIGNIFICADO_DEL_TIPO[codigo]}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
          </FieldSet>
        )}
      />
      {tipo === 'FINAL' && (
        <div className="space-y-2 rounded-md border bg-muted/40 p-3 text-sm">
          <p>
            Saldo no utilizado que se declara:{' '}
            <span className="font-medium tabular-nums">
              {formatearMonto(rendicion.saldoDisponible)}
            </span>
          </p>
          <Controller
            control={formulario.control}
            name="sinMasGastos"
            render={({ field, fieldState }) => (
              <div>
                <label
                  htmlFor={`${prefijo}-sin-mas-gastos`}
                  className="flex min-h-11 cursor-pointer items-center gap-3 font-medium md:min-h-9"
                >
                  <input
                    id={`${prefijo}-sin-mas-gastos`}
                    type="checkbox"
                    className="size-4 shrink-0 accent-primary"
                    checked={field.value}
                    onChange={(evento) => field.onChange(evento.target.checked)}
                    onBlur={field.onBlur}
                    ref={field.ref}
                    aria-invalid={fieldState.invalid}
                  />
                  Declaro que no habrá más gastos con esta tarjeta
                </label>
                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
              </div>
            )}
          />
        </div>
      )}
    </DialogoConFormulario>
  );
}

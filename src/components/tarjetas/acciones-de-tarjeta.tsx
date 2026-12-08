'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  useForm,
  useWatch,
  type Control,
  type FieldValues,
  type UseFormReturn,
} from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { DialogoConFormulario } from '@/components/comunes/dialogo-con-formulario';
import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { CampoAreaDeTexto, CampoSeleccion, CampoTexto } from '@/components/comunes/formulario';
import { Button } from '@/components/ui/button';
import {
  esquemaDeAnulacion,
  esquemaDeBloqueo,
  esquemaDeCambioDeSubestado,
  esquemaDeDesbloqueo,
} from '@/lib/estados-de-tarjeta';
import { formatearMonto } from '@/lib/formato';
import { esquemaDeAjusteDeMonto } from '@/lib/tarjetas';
import { LARGO_MAXIMO_DE_MOTIVO } from '@/lib/validaciones';
import {
  ajustarMontoDeTarjeta,
  anularTarjeta,
  bloquearTarjeta,
  cambiarSubestadoDeTarjeta,
  desbloquearTarjeta,
} from '@/server/acciones/tarjetas';
import type {
  AccionesDeTarjeta as AccionesPosibles,
  OpcionDeMotivo,
  OpcionDeSubestado,
} from '@/server/consultas/tarjetas';

type Tarjeta = { id: string; identificador: string; version: number };

/*
 * Los diálogos validan solo sus campos. La tarjeta y su versión las agrega el envío desde la ficha
 * que se está viendo, y la acción vuelve a validar todo con el esquema completo.
 */
const formularioDeBloqueo = esquemaDeBloqueo.omit({ tarjetaId: true, version: true });
const formularioDeAnulacion = esquemaDeAnulacion.omit({ tarjetaId: true, version: true });
const formularioDeDesbloqueo = esquemaDeDesbloqueo.omit({ tarjetaId: true, version: true });
const formularioDeSubestado = esquemaDeCambioDeSubestado.omit({ tarjetaId: true, version: true });
const formularioDeAjuste = esquemaDeAjusteDeMonto.omit({ tarjetaId: true, version: true });

type DatosConMotivo = z.input<typeof formularioDeBloqueo>;
type MotivoElegido = z.output<typeof formularioDeBloqueo>;
type DatosDeDesbloqueo = z.input<typeof formularioDeDesbloqueo>;
type Desbloqueo = z.output<typeof formularioDeDesbloqueo>;
type DatosDeSubestado = z.input<typeof formularioDeSubestado>;
type CambioDeSubestado = z.output<typeof formularioDeSubestado>;
type DatosDeAjuste = z.input<typeof formularioDeAjuste>;
type Ajuste = z.output<typeof formularioDeAjuste>;

const CAMPOS_CON_MOTIVO = ['motivoId', 'detalle', 'subestadoId'] as const;
const CAMPOS_SIN_CATALOGO = ['detalle', 'subestadoId'] as const;
const CAMPOS_DEL_AJUSTE = ['montoNuevo', 'detalle'] as const;
const SIN_MOTIVO: DatosConMotivo = { motivoId: '', detalle: '', subestadoId: '' };

/**
 * Detalle del motivo: obligatorio si el motivo elegido es «Otro». Lo usan también otros diálogos con
 * motivo del catálogo, como «Anular lote» de la carga masiva.
 */
export function CampoDeDetalle<T extends { motivoId: string; detalle: string }>({
  control,
  motivos,
}: {
  control: Control<T>;
  motivos: readonly OpcionDeMotivo[];
}) {
  const campos = control as unknown as Control<{ motivoId: string; detalle: string }>;
  const motivoId = useWatch({ control: campos, name: 'motivoId' });
  const exigeDetalle = motivos.some((motivo) => motivo.valor === motivoId && motivo.exigeDetalle);
  return (
    <CampoAreaDeTexto
      control={campos}
      nombre="detalle"
      etiqueta={exigeDetalle ? 'Detalle' : 'Detalle (opcional)'}
      descripcion={
        exigeDetalle
          ? 'Con este motivo, explique qué pasó: al menos 10 caracteres.'
          : 'Lo que ayude a entender el motivo.'
      }
      largoMaximo={LARGO_MAXIMO_DE_MOTIVO}
    />
  );
}

/** Subestado opcional del estado con que queda la tarjeta, si ese estado tiene subestados. */
function CampoDeSubestado<T extends { subestadoId: string }>({
  control,
  subestados,
}: {
  control: Control<T>;
  subestados: readonly OpcionDeSubestado[];
}) {
  if (subestados.length === 0) return null;
  return (
    <CampoSeleccion
      control={control as unknown as Control<{ subestadoId: string }>}
      nombre="subestadoId"
      etiqueta="Subestado (opcional)"
      opciones={subestados}
      opcionVacia="Sin subestado"
    />
  );
}

/**
 * Formulario de un diálogo de la ficha: al confirmar, ejecuta la acción con la tarjeta y su versión,
 * muestra el resultado y vuelve a leer la ficha.
 */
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
    cerrar() {
      setAbierto(false);
      formulario.reset(inicial);
      router.refresh();
    },
    cambiarApertura(valor: boolean) {
      if (enviando) return;
      setAbierto(valor);
      if (!valor) formulario.reset(inicial);
    },
  };
}

/** «Bloquear» (RN-04): motivo del catálogo, detalle y subestado de Bloqueada. */
function DialogoDeBloqueo({
  tarjeta,
  motivos,
  subestados,
}: {
  tarjeta: Tarjeta;
  motivos: readonly OpcionDeMotivo[];
  subestados: readonly OpcionDeSubestado[];
}) {
  const formulario = useForm<DatosConMotivo, unknown, MotivoElegido>({
    resolver: zodResolver(formularioDeBloqueo),
    defaultValues: SIN_MOTIVO,
  });
  const dialogo = useDialogo(formulario, SIN_MOTIVO);
  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await bloquearTarjeta({
      ...datos,
      tarjetaId: tarjeta.id,
      version: tarjeta.version,
    });
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, CAMPOS_CON_MOTIVO);
      return;
    }
    toast.success(`Se bloqueó la tarjeta ${tarjeta.identificador}.`);
    dialogo.cerrar();
  });
  return (
    <DialogoConFormulario
      boton="Bloquear"
      titulo={`Bloquear la tarjeta ${tarjeta.identificador}`}
      descripcion="La tarjeta queda suspendida hasta que se desbloquee, y vuelve entonces a su estado actual."
      abierto={dialogo.abierto}
      cambiarApertura={dialogo.cambiarApertura}
      enviar={enviar}
      enviando={dialogo.enviando}
      textoEnviar="Bloquear tarjeta"
      textoEnviando="Bloqueando…"
    >
      <CampoSeleccion
        control={formulario.control}
        nombre="motivoId"
        etiqueta="Motivo"
        opciones={motivos}
      />
      <CampoDeDetalle control={formulario.control} motivos={motivos} />
      <CampoDeSubestado control={formulario.control} subestados={subestados} />
    </DialogoConFormulario>
  );
}

/** «Anular» (RN-03, RN-06): estado final. Motivo del catálogo, detalle y subestado de Anulada. */
function DialogoDeAnulacion({
  tarjeta,
  motivos,
  subestados,
}: {
  tarjeta: Tarjeta;
  motivos: readonly OpcionDeMotivo[];
  subestados: readonly OpcionDeSubestado[];
}) {
  const formulario = useForm<DatosConMotivo, unknown, MotivoElegido>({
    resolver: zodResolver(formularioDeAnulacion),
    defaultValues: SIN_MOTIVO,
  });
  const dialogo = useDialogo(formulario, SIN_MOTIVO);
  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await anularTarjeta({
      ...datos,
      tarjetaId: tarjeta.id,
      version: tarjeta.version,
    });
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, CAMPOS_CON_MOTIVO);
      return;
    }
    toast.success(`Se anuló la tarjeta ${tarjeta.identificador}.`);
    dialogo.cerrar();
  });
  return (
    <DialogoConFormulario
      boton="Anular"
      titulo={`Anular la tarjeta ${tarjeta.identificador}`}
      descripcion="Anulada es un estado final: la tarjeta deja de usarse y no vuelve a cambiar de estado. No se puede deshacer."
      abierto={dialogo.abierto}
      cambiarApertura={dialogo.cambiarApertura}
      enviar={enviar}
      enviando={dialogo.enviando}
      textoEnviar="Anular tarjeta"
      textoEnviando="Anulando…"
      destructiva
    >
      <CampoSeleccion
        control={formulario.control}
        nombre="motivoId"
        etiqueta="Motivo"
        opciones={motivos}
      />
      <CampoDeDetalle control={formulario.control} motivos={motivos} />
      <CampoDeSubestado control={formulario.control} subestados={subestados} />
    </DialogoConFormulario>
  );
}

/** «Desbloquear» (RN-05): vuelve al estado previo, con motivo escrito. */
function DialogoDeDesbloqueo({
  tarjeta,
  estadoAlQueVuelve,
  subestados,
}: {
  tarjeta: Tarjeta;
  estadoAlQueVuelve: string;
  subestados: readonly OpcionDeSubestado[];
}) {
  const inicial: DatosDeDesbloqueo = { detalle: '', subestadoId: '' };
  const formulario = useForm<DatosDeDesbloqueo, unknown, Desbloqueo>({
    resolver: zodResolver(formularioDeDesbloqueo),
    defaultValues: inicial,
  });
  const dialogo = useDialogo(formulario, inicial);
  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await desbloquearTarjeta({
      ...datos,
      tarjetaId: tarjeta.id,
      version: tarjeta.version,
    });
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, CAMPOS_SIN_CATALOGO);
      return;
    }
    toast.success(`Se desbloqueó la tarjeta ${tarjeta.identificador}.`);
    dialogo.cerrar();
  });
  return (
    <DialogoConFormulario
      boton="Desbloquear"
      titulo={`Desbloquear la tarjeta ${tarjeta.identificador}`}
      descripcion={`La tarjeta vuelve a «${estadoAlQueVuelve}», el estado que tenía al bloquearla.`}
      abierto={dialogo.abierto}
      cambiarApertura={dialogo.cambiarApertura}
      enviar={enviar}
      enviando={dialogo.enviando}
      textoEnviar="Desbloquear tarjeta"
      textoEnviando="Desbloqueando…"
    >
      <CampoAreaDeTexto
        control={formulario.control}
        nombre="detalle"
        etiqueta="Motivo"
        descripcion="Por qué se desbloquea: al menos 10 caracteres."
        largoMaximo={LARGO_MAXIMO_DE_MOTIVO}
      />
      <CampoDeSubestado control={formulario.control} subestados={subestados} />
    </DialogoConFormulario>
  );
}

/** «Cambiar subestado» (L.4): lo cambia o lo quita sin cambiar el estado, con motivo escrito. */
function DialogoDeSubestado({
  tarjeta,
  subestadoActual,
  subestados,
}: {
  tarjeta: Tarjeta;
  subestadoActual: string | null;
  subestados: readonly OpcionDeSubestado[];
}) {
  const inicial: DatosDeSubestado = { subestadoId: subestadoActual ?? '', detalle: '' };
  const formulario = useForm<DatosDeSubestado, unknown, CambioDeSubestado>({
    resolver: zodResolver(formularioDeSubestado),
    defaultValues: inicial,
  });
  const dialogo = useDialogo(formulario, inicial);
  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await cambiarSubestadoDeTarjeta({
      ...datos,
      tarjetaId: tarjeta.id,
      version: tarjeta.version,
    });
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, CAMPOS_SIN_CATALOGO);
      return;
    }
    toast.success(`Se cambió el subestado de la tarjeta ${tarjeta.identificador}.`);
    dialogo.cerrar();
  });
  return (
    <DialogoConFormulario
      boton="Cambiar subestado"
      titulo={`Cambiar el subestado de la tarjeta ${tarjeta.identificador}`}
      descripcion="El subestado clasifica la tarjeta dentro de su estado actual. No cambia su estado."
      abierto={dialogo.abierto}
      cambiarApertura={dialogo.cambiarApertura}
      enviar={enviar}
      enviando={dialogo.enviando}
      textoEnviar="Guardar subestado"
    >
      <CampoSeleccion
        control={formulario.control}
        nombre="subestadoId"
        etiqueta="Subestado"
        opciones={subestados}
        opcionVacia="Sin subestado"
      />
      <CampoAreaDeTexto
        control={formulario.control}
        nombre="detalle"
        etiqueta="Motivo"
        descripcion="Por qué cambia el subestado: al menos 10 caracteres."
        largoMaximo={LARGO_MAXIMO_DE_MOTIVO}
      />
    </DialogoConFormulario>
  );
}

/**
 * «Ajustar monto» (C.5, RN-16): después de la primera asignación, el monto asignado solo cambia así,
 * con motivo. Queda en el historial de movimientos y en la bitácora.
 */
function DialogoDeAjusteDeMonto({
  tarjeta,
  montoActual,
}: {
  tarjeta: Tarjeta;
  montoActual: number;
}) {
  const inicial: DatosDeAjuste = { montoNuevo: '', detalle: '' };
  const formulario = useForm<DatosDeAjuste, unknown, Ajuste>({
    resolver: zodResolver(formularioDeAjuste),
    defaultValues: inicial,
  });
  const dialogo = useDialogo(formulario, inicial);
  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await ajustarMontoDeTarjeta({
      ...datos,
      tarjetaId: tarjeta.id,
      version: tarjeta.version,
    });
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, CAMPOS_DEL_AJUSTE);
      return;
    }
    toast.success(
      `Se ajustó el monto de la tarjeta ${tarjeta.identificador} a ${formatearMonto(datos.montoNuevo)}.`,
    );
    dialogo.cerrar();
  });
  return (
    <DialogoConFormulario
      boton="Ajustar monto"
      titulo={`Ajustar el monto de la tarjeta ${tarjeta.identificador}`}
      descripcion={`El monto asignado hoy es ${formatearMonto(montoActual)}. El ajuste queda en el historial de movimientos y en la bitácora, con su motivo.`}
      abierto={dialogo.abierto}
      cambiarApertura={dialogo.cambiarApertura}
      enviar={enviar}
      enviando={dialogo.enviando}
      textoEnviar="Ajustar monto"
      textoEnviando="Ajustando…"
    >
      <CampoTexto
        control={formulario.control}
        nombre="montoNuevo"
        etiqueta="Monto nuevo"
        descripcion="En pesos, sin decimales: por ejemplo 50.000."
        modoDeEntrada="numeric"
        autoComplete="off"
      />
      <CampoAreaDeTexto
        control={formulario.control}
        nombre="detalle"
        etiqueta="Motivo"
        descripcion="Por qué cambia el monto: al menos 10 caracteres."
        largoMaximo={LARGO_MAXIMO_DE_MOTIVO}
      />
    </DialogoConFormulario>
  );
}

/**
 * Botones de la ficha que cambian la tarjeta: «Asignar» (D.1), «Editar» y «Ajustar monto» (C.5), y
 * los cambios de estado o de subestado (C.8, L.4). La ficha decide cuáles se muestran según el
 * estado, las transiciones habilitadas y el permiso; el servidor los vuelve a comprobar todos.
 */
export function AccionesDeTarjeta({
  tarjeta,
  subestadoActual,
  acciones,
}: {
  tarjeta: Tarjeta;
  subestadoActual: string | null;
  acciones: AccionesPosibles;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {acciones.asignar && (
        <Button asChild>
          <Link href={acciones.asignar}>Asignar</Link>
        </Button>
      )}
      {acciones.editar && (
        <Button asChild variant="outline">
          <Link href={`/tarjetas/${tarjeta.id}/editar`}>Editar</Link>
        </Button>
      )}
      {acciones.ajustarMonto && (
        <DialogoDeAjusteDeMonto tarjeta={tarjeta} montoActual={acciones.ajustarMonto.montoActual} />
      )}
      {acciones.bloquear && <DialogoDeBloqueo tarjeta={tarjeta} {...acciones.bloquear} />}
      {acciones.desbloquear && <DialogoDeDesbloqueo tarjeta={tarjeta} {...acciones.desbloquear} />}
      {acciones.cambiarSubestado && (
        <DialogoDeSubestado
          tarjeta={tarjeta}
          subestadoActual={subestadoActual}
          subestados={acciones.cambiarSubestado.subestados}
        />
      )}
      {acciones.anular && <DialogoDeAnulacion tarjeta={tarjeta} {...acciones.anular} />}
    </div>
  );
}

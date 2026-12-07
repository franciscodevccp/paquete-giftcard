'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { cantidad } from '@/components/comunes/carga-masiva';
import { DialogoConFormulario } from '@/components/comunes/dialogo-con-formulario';
import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { CampoSeleccion } from '@/components/comunes/formulario';
import { esquemaDeAnulacionDeLote } from '@/lib/carga-de-tarjetas';
import { formatearEntero } from '@/lib/formato';
import { anularLoteDeCarga } from '@/server/acciones/tarjetas';
import type { OpcionDeMotivo } from '@/server/consultas/tarjetas';

import { CampoDeDetalle } from './acciones-de-tarjeta';

/* El diálogo valida solo sus campos. El lote y su versión los agrega el envío desde su fila. */
const formulario = esquemaDeAnulacionDeLote.omit({ loteId: true, version: true });

type Datos = z.input<typeof formulario>;
type Anulacion = z.output<typeof formulario>;

const CAMPOS = ['motivoId', 'detalle'] as const;
const SIN_MOTIVO: Datos = { motivoId: '', detalle: '' };

/**
 * «Anular lote» (RN-24): anula todas las tarjetas del lote que no estén anuladas, con un motivo del
 * catálogo. El servidor rechaza el lote completo si alguna tarjeta ya fue asignada.
 */
export function AnularLote({
  lote,
  motivos,
}: {
  lote: { id: string; version: number; archivo: string; tarjetas: number };
  motivos: readonly OpcionDeMotivo[];
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const datos = useForm<Datos, unknown, Anulacion>({
    resolver: zodResolver(formulario),
    defaultValues: SIN_MOTIVO,
  });
  const enviando = datos.formState.isSubmitting;

  const enviar = datos.handleSubmit(async (elegido) => {
    const resultado = await anularLoteDeCarga({
      ...elegido,
      loteId: lote.id,
      version: lote.version,
    });
    if (!resultado.ok) {
      aplicarErroresDeCampos(datos, resultado.error, CAMPOS);
      return;
    }
    const { anuladas } = resultado.datos;
    toast.success(
      anuladas === 0
        ? `Se anuló el lote ${lote.archivo}. Sus tarjetas ya estaban anuladas.`
        : `Se anuló el lote ${lote.archivo} y ${anuladas === 1 ? 'su tarjeta' : `sus ${formatearEntero(anuladas)} tarjetas`}.`,
    );
    setAbierto(false);
    datos.reset(SIN_MOTIVO);
    router.refresh();
  });

  return (
    <DialogoConFormulario
      boton="Anular lote"
      titulo={`Anular el lote ${lote.archivo}`}
      descripcion={`El lote tiene ${cantidad(lote.tarjetas, 'tarjeta', 'tarjetas')}: se anulan todas las que no estén anuladas. Si alguna ya fue asignada, no se anula ninguna. No se puede deshacer.`}
      abierto={abierto}
      cambiarApertura={(valor) => {
        if (enviando) return;
        setAbierto(valor);
        if (!valor) datos.reset(SIN_MOTIVO);
      }}
      enviar={enviar}
      enviando={enviando}
      textoEnviar="Anular lote"
      textoEnviando="Anulando…"
      destructiva
    >
      <CampoSeleccion
        control={datos.control}
        nombre="motivoId"
        etiqueta="Motivo"
        opciones={motivos}
      />
      <CampoDeDetalle control={datos.control} motivos={motivos} />
    </DialogoConFormulario>
  );
}

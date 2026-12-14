'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { FileText, Paperclip, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import {
  BotonEnviar,
  CampoAreaDeTexto,
  CampoSeleccion,
  CampoTexto,
} from '@/components/comunes/formulario';
import { Button } from '@/components/ui/button';
import { FieldError, FieldLegend, FieldSet } from '@/components/ui/field';
import { ARCHIVOS_ACEPTADOS, problemaDelArchivoElegido } from '@/lib/documentos';
import { formatearTamanoDeArchivo } from '@/lib/repositorio-de-documentos';
import {
  esquemaDeTicket,
  LARGO_DE_LA_DESCRIPCION,
  LARGO_DEL_TITULO,
  NIVELES,
  NIVELES_DE_TICKET,
  type TicketEscrito,
  type TicketNuevo,
} from '@/lib/tickets';
import { cn } from '@/lib/utils';
import { registrarTicket } from '@/server/acciones/soporte';

import { enviarAdjunto } from './enviar-adjunto';

const CAMPOS = ['titulo', 'descripcion', 'nivel', 'categoriaId'] as const;
/* El nivel empieza sin elegir: lo propone quien registra la incidencia. */
const VACIO = { titulo: '', descripcion: '', categoriaId: '' };

/** Un archivo elegido para adjuntar al registrar, con lo que impide enviarlo, revisado al elegirlo. */
type Elegido = { clave: string; archivo: File; problema: string | null };

/**
 * «Registrar incidencia» (K.4, K.9; RN-115): título, descripción, nivel propuesto con la definición
 * de cada nivel a la vista, categoría y adjuntos opcionales. Los adjuntos se envían uno tras otro
 * apenas se registra el ticket: si uno no se adjunta, el ticket queda registrado, el aviso dice cuál
 * y por qué, y la persona lo adjunta desde el detalle. Al terminar se abre el detalle del ticket.
 */
export function FormularioDeTicket({
  categorias,
  tamanoMaximoMb,
}: {
  categorias: readonly { valor: string; etiqueta: string }[];
  tamanoMaximoMb: number;
}) {
  const router = useRouter();
  const selector = useRef<HTMLInputElement>(null);
  const siguiente = useRef(0);
  const [elegidos, setElegidos] = useState<Elegido[]>([]);
  const formulario = useForm<TicketEscrito, unknown, TicketNuevo>({
    resolver: zodResolver(esquemaDeTicket),
    defaultValues: VACIO,
  });

  function elegir(lista: FileList | null) {
    const nuevos = Array.from(lista ?? []).map((archivo): Elegido => {
      siguiente.current += 1;
      return {
        clave: `${siguiente.current}`,
        archivo,
        problema: problemaDelArchivoElegido(archivo, tamanoMaximoMb),
      };
    });
    setElegidos((actuales) => [...actuales, ...nuevos]);
  }

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await registrarTicket(datos);
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, CAMPOS);
      return;
    }
    const { id, folio } = resultado.datos;
    let adjuntados = 0;
    const rechazos: string[] = [];
    // De a uno, para que cada archivo reciba su respuesta.
    for (const { archivo } of elegidos.filter((elegido) => elegido.problema === null)) {
      const rechazo = await enviarAdjunto(archivo, id);
      if (rechazo === null) adjuntados += 1;
      else rechazos.push(`No se adjuntó «${archivo.name}». ${rechazo}`);
    }
    toast.success(
      adjuntados === 0
        ? `Se registró el ticket ${folio}.`
        : `Se registró el ticket ${folio} con ${adjuntados === 1 ? '1 adjunto' : `${adjuntados} adjuntos`}.`,
    );
    for (const rechazo of rechazos) {
      toast.error(`${rechazo} Adjúntelo de nuevo desde el detalle del ticket.`, {
        duration: 10_000,
      });
    }
    router.push(`/soporte/${id}`);
  });

  const enviando = formulario.formState.isSubmitting;

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="max-w-3xl space-y-5">
      <CampoTexto
        control={formulario.control}
        nombre="titulo"
        etiqueta="Título"
        descripcion={`Un resumen del problema, de ${LARGO_DEL_TITULO.minimo} a ${LARGO_DEL_TITULO.maximo} caracteres.`}
      />
      <CampoAreaDeTexto
        control={formulario.control}
        nombre="descripcion"
        etiqueta="Descripción"
        descripcion="Qué pasó, en qué pantalla y qué estaba haciendo. No escriba contraseñas, claves de tarjetas ni nombres o RUN de niños, niñas o adolescentes."
        largoMaximo={LARGO_DE_LA_DESCRIPCION.maximo}
      />
      <Controller
        control={formulario.control}
        name="nivel"
        render={({ field, fieldState }) => (
          <FieldSet data-invalid={fieldState.invalid}>
            <FieldLegend variant="label">Nivel del incidente</FieldLegend>
            <p className="text-sm text-muted-foreground">
              Proponga el nivel según el efecto en su trabajo. Soporte puede reclasificarlo.
            </p>
            <div className="grid gap-2">
              {NIVELES_DE_TICKET.map((codigo, indice) => {
                const nivel = NIVELES[codigo];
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
                      name={field.name}
                      value={codigo}
                      checked={elegido}
                      onChange={() => field.onChange(codigo)}
                      onBlur={field.onBlur}
                      ref={indice === 0 ? field.ref : undefined}
                      className="mt-1 size-4 accent-primary"
                    />
                    <span className="min-w-0 space-y-1">
                      <EtiquetaEstado etiqueta={nivel.nombre} tono={nivel.tono} />
                      <span className="block text-sm text-muted-foreground">
                        {nivel.definicion}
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
      <CampoSeleccion
        control={formulario.control}
        nombre="categoriaId"
        etiqueta="Categoría"
        opciones={categorias}
      />
      <FieldSet>
        <FieldLegend variant="label">Adjuntos (opcional)</FieldLegend>
        <p className="text-sm text-muted-foreground">
          Capturas de pantalla o documentos que ayuden a entender el problema: imágenes JPEG, PNG o
          WebP, o PDF, de hasta {tamanoMaximoMb} MB cada uno. No adjunte documentos con datos de
          niños, niñas o adolescentes.
        </p>
        <div>
          <Button
            type="button"
            variant="outline"
            disabled={enviando}
            onClick={() => selector.current?.click()}
          >
            <Paperclip aria-hidden />
            Elegir archivos
          </Button>
        </div>
        <input
          ref={selector}
          type="file"
          multiple
          accept={ARCHIVOS_ACEPTADOS}
          hidden
          aria-label="Archivos para adjuntar"
          onChange={(evento) => {
            elegir(evento.currentTarget.files);
            // Se vacía para que el mismo archivo se pueda elegir otra vez.
            evento.currentTarget.value = '';
          }}
        />
        {elegidos.length > 0 && (
          <ul aria-label="Archivos por adjuntar" className="divide-y rounded-lg border">
            {elegidos.map((elegido) => (
              <li
                key={elegido.clave}
                aria-label={elegido.archivo.name}
                className="flex items-start gap-3 p-3 text-sm"
              >
                <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="font-medium [overflow-wrap:anywhere]">{elegido.archivo.name}</p>
                  <p className="text-muted-foreground">
                    {formatearTamanoDeArchivo(elegido.archivo.size)}
                  </p>
                  {elegido.problema && (
                    <p role="alert" className="text-destructive">
                      {elegido.problema} Este archivo no se adjuntará.
                    </p>
                  )}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={enviando}
                  aria-label={`Quitar ${elegido.archivo.name}`}
                  onClick={() =>
                    setElegidos((actuales) =>
                      actuales.filter((otro) => otro.clave !== elegido.clave),
                    )
                  }
                >
                  <X aria-hidden />
                  Quitar
                </Button>
              </li>
            ))}
          </ul>
        )}
      </FieldSet>
      <BotonEnviar enviando={enviando} textoEnviando="Registrando…">
        Registrar incidencia
      </BotonEnviar>
    </form>
  );
}

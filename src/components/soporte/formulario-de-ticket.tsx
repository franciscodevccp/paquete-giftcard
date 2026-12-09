'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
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
import { FieldError, FieldLegend, FieldSet } from '@/components/ui/field';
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

const CAMPOS = ['titulo', 'descripcion', 'nivel', 'categoriaId'] as const;
/* El nivel empieza sin elegir: lo propone quien registra la incidencia. */
const VACIO = { titulo: '', descripcion: '', categoriaId: '' };

/**
 * «Registrar incidencia» (K.4, K.9; RN-115): título, descripción, nivel propuesto con la definición
 * de cada nivel a la vista y categoría. Al registrarla se abre el detalle del ticket.
 */
export function FormularioDeTicket({
  categorias,
}: {
  categorias: readonly { valor: string; etiqueta: string }[];
}) {
  const router = useRouter();
  const formulario = useForm<TicketEscrito, unknown, TicketNuevo>({
    resolver: zodResolver(esquemaDeTicket),
    defaultValues: VACIO,
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await registrarTicket(datos);
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, CAMPOS);
      return;
    }
    toast.success(`Se registró el ticket ${resultado.datos.folio}.`);
    router.push(`/soporte/${resultado.datos.id}`);
  });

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
      <BotonEnviar enviando={formulario.formState.isSubmitting} textoEnviando="Registrando…">
        Registrar incidencia
      </BotonEnviar>
    </form>
  );
}

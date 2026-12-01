'use client';

import { useId, useState, type ReactNode } from 'react';

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import { LARGO_MAXIMO_DE_MOTIVO, LARGO_MINIMO_DE_MOTIVO, validarMotivo } from '@/lib/validaciones';

type Propiedades = {
  /** Botón que abre el diálogo. */
  children: ReactNode;
  titulo: string;
  descripcion: string;
  textoConfirmar: string;
  /** Pide un motivo antes de confirmar. */
  conMotivo?: boolean;
  largoMinimoDeMotivo?: number;
  /** Acción destructiva: el botón de confirmar se muestra en rojo. */
  destructiva?: boolean;
  /**
   * Ejecuta la acción con el motivo, si lo pide. Si devuelve un texto, es un error: el diálogo queda
   * abierto y lo muestra.
   */
  alConfirmar: (motivo: string | undefined) => Promise<string | void> | string | void;
};

/**
 * Confirmación de una acción que no se puede deshacer, con motivo cuando corresponde
 * (docs/06-modulos-y-pantallas.md, regla 4).
 */
export function DialogoConfirmacion({
  children,
  titulo,
  descripcion,
  textoConfirmar,
  conMotivo = false,
  largoMinimoDeMotivo = LARGO_MINIMO_DE_MOTIVO,
  destructiva = false,
  alConfirmar,
}: Propiedades) {
  const idMotivo = useId();
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enCurso, setEnCurso] = useState(false);

  function cambiarApertura(valor: boolean) {
    if (enCurso) return;
    setAbierto(valor);
    if (!valor) {
      setMotivo('');
      setError(null);
    }
  }

  async function confirmar() {
    const errorDeMotivo = conMotivo ? validarMotivo(motivo, largoMinimoDeMotivo) : null;
    if (errorDeMotivo) {
      setError(errorDeMotivo);
      return;
    }
    setEnCurso(true);
    try {
      const resultado = await alConfirmar(conMotivo ? motivo.trim() : undefined);
      if (typeof resultado === 'string') {
        setError(resultado);
        return;
      }
      setAbierto(false);
      setMotivo('');
      setError(null);
    } finally {
      setEnCurso(false);
    }
  }

  return (
    <AlertDialog open={abierto} onOpenChange={cambiarApertura}>
      <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{titulo}</AlertDialogTitle>
          <AlertDialogDescription>{descripcion}</AlertDialogDescription>
        </AlertDialogHeader>
        {conMotivo ? (
          <Field data-invalid={error !== null}>
            <FieldLabel htmlFor={idMotivo}>Motivo</FieldLabel>
            <Textarea
              id={idMotivo}
              value={motivo}
              rows={3}
              maxLength={LARGO_MAXIMO_DE_MOTIVO}
              aria-invalid={error !== null}
              onChange={(evento) => {
                setMotivo(evento.target.value);
                setError(null);
              }}
            />
            <FieldDescription>Al menos {largoMinimoDeMotivo} caracteres.</FieldDescription>
            {error && <FieldError>{error}</FieldError>}
          </Field>
        ) : (
          error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={enCurso}>Cancelar</AlertDialogCancel>
          <Button
            variant={destructiva ? 'destructive' : 'default'}
            disabled={enCurso}
            aria-busy={enCurso}
            onClick={() => void confirmar()}
          >
            {enCurso ? 'Procesando…' : textoConfirmar}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

'use client';

import { TriangleAlert } from 'lucide-react';

import { Button } from '@/components/ui/button';

import { PaginaDeEstado } from './pagina-de-estado';

/** Código de referencia de un error del servidor: el `digest` que Next.js anota en los registros. */
export function codigoDeReferencia(error: unknown): string | null {
  if (typeof error !== 'object' || error === null || !('digest' in error)) return null;
  return typeof error.digest === 'string' && error.digest !== '' ? error.digest : null;
}

/**
 * Error inesperado (docs/06-modulos-y-pantallas.md, «Pantallas de estado»): mensaje breve, código
 * de referencia para soporte y botón «Reintentar». Nunca muestra el detalle técnico del error.
 */
export function ContenidoDeError({ error, retry }: { error: unknown; retry: () => void }) {
  const codigo = codigoDeReferencia(error);

  return (
    <PaginaDeEstado
      icono={TriangleAlert}
      titulo="Ocurrió un error inesperado"
      acciones={<Button onClick={retry}>Reintentar</Button>}
    >
      <p>
        Vuelva a intentarlo. Si el problema sigue, escriba a soporte
        {codigo ? ' e indique el código de referencia.' : '.'}
      </p>
      {codigo && (
        <p>
          Código de referencia: <span className="font-mono text-foreground">{codigo}</span>
        </p>
      )}
    </PaginaDeEstado>
  );
}

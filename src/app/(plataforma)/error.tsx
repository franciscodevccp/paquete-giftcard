'use client';

import { ContenidoDeError } from '@/components/estructura/contenido-de-error';

/** Error inesperado dentro de la plataforma: se muestra con el menú y la barra superior. */
export default function ErrorDeLaPlataforma({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return <ContenidoDeError error={error} retry={retry} />;
}

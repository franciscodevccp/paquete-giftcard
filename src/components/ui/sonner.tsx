'use client';

import { Toaster as Sonner, type ToasterProps } from 'sonner';

/**
 * Mensajes de resultado de las acciones (docs/06-modulos-y-pantallas.md, regla 4). Es el componente
 * de shadcn sin `next-themes`: la plataforma usa solo el tema claro.
 */
function Toaster(props: ToasterProps) {
  return <Sonner theme="light" position="top-center" richColors closeButton {...props} />;
}

export { Toaster };

'use client';

import { Printer } from 'lucide-react';

import { Button } from '@/components/ui/button';

/** «Imprimir»: abre la impresión del navegador, que también guarda la página como PDF. */
export function BotonImprimir({ children = 'Imprimir' }: { children?: string }) {
  return (
    <Button type="button" variant="outline" onClick={() => window.print()} className="print:hidden">
      <Printer aria-hidden />
      {children}
    </Button>
  );
}

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';

/** Enlace a la pantalla anterior de un módulo, por ejemplo del formulario al listado. */
export function EnlaceDeRegreso({ href, children }: { href: string; children: string }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground hover:underline md:min-h-0"
    >
      <ArrowLeft className="size-4" aria-hidden />
      {children}
    </Link>
  );
}

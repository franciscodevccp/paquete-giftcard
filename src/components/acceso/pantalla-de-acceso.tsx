import type { ReactNode } from 'react';

/** Marco de las pantallas de acceso (ingreso, recuperación y cambio de contraseña). */
export function PantallaDeAcceso({
  titulo,
  subtitulo,
  children,
}: {
  titulo: string;
  subtitulo: string;
  children: ReactNode;
}) {
  return (
    <main className="flex min-h-svh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm space-y-6">
        <div className="space-y-1 text-center">
          <h1 className="text-2xl font-semibold">{titulo}</h1>
          <p className="text-sm text-balance text-muted-foreground">{subtitulo}</p>
        </div>
        {children}
      </div>
    </main>
  );
}

/** Mensaje destacado de una pantalla de acceso: un rechazo o una confirmación. */
export function AvisoDeAcceso({
  tipo,
  children,
}: {
  tipo: 'error' | 'exito';
  children: ReactNode;
}) {
  return tipo === 'error' ? (
    <p
      role="alert"
      className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      {children}
    </p>
  ) : (
    <p
      role="status"
      className="rounded-md border border-emerald-600/40 bg-emerald-600/10 px-3 py-2 text-sm text-emerald-900 dark:text-emerald-100"
    >
      {children}
    </p>
  );
}

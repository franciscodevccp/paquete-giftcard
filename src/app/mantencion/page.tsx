import { Wrench } from 'lucide-react';
import type { Metadata } from 'next';

import { FranjaDeLaDemo } from '@/components/estructura/franja-de-la-demo';
import { PaginaDeEstado } from '@/components/estructura/pagina-de-estado';
import { formatearFechaHora } from '@/lib/formato';
import { mantencionEnCurso } from '@/server/consultas/mantenciones';
import { registro } from '@/server/registro';

export const metadata: Metadata = { title: 'Mantención' };

/** La mantención en curso, o null si no hay o si la base no responde. */
async function leerMantencion(): Promise<{ titulo: string; fin: Date } | null> {
  try {
    return await mantencionEnCurso();
  } catch (error) {
    registro.error({ err: error }, 'No se pudo leer la mantención en curso');
    return null;
  }
}

/**
 * Mantención en curso (docs/06-modulos-y-pantallas.md, «Pantallas de estado»): con la hora estimada
 * de término del aviso en curso (T10.3, RN-123). Sin aviso, o si la base no responde durante la
 * mantención, un texto general.
 */
export default async function Mantencion() {
  const mantencion = await leerMantencion();
  return (
    <>
      <FranjaDeLaDemo />
      <main className="flex min-h-svh items-center justify-center">
        <PaginaDeEstado icono={Wrench} titulo="La plataforma está en mantención">
          {mantencion ? (
            <>
              <p className="[overflow-wrap:anywhere]">{mantencion.titulo}.</p>
              <p>
                Término estimado: <strong>{formatearFechaHora(mantencion.fin)}</strong>, hora de
                Chile. Vuelva a ingresar después de esa hora.
              </p>
            </>
          ) : (
            <p>Estamos realizando una mantención programada. Vuelva a ingresar más tarde.</p>
          )}
        </PaginaDeEstado>
      </main>
    </>
  );
}

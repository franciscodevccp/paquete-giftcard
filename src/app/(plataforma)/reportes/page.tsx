import { ChartColumn } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';

import { PERMISO_DE_REPORTES } from '@/server/consultas/reportes';
import { REPORTES } from '@/server/reportes/catalogo';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Reportes' };

/**
 * Índice de reportes (RN-124; docs/06-modulos-y-pantallas.md, «10. Reportes»): una entrada por
 * reporte, con su nombre exacto de las bases y lo que muestra, en el orden del catálogo. Exige
 * `reportes.ver`; cada reporte aplica además su alcance.
 */
export default async function Reportes() {
  await exigirPermisoEnPagina(PERMISO_DE_REPORTES);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Reportes</h1>
        <p className="max-w-2xl text-muted-foreground">
          Elija un reporte. Todos se filtran por período, región y unidad, muestran sus totales y
          consideran solo las unidades a su cargo.
        </p>
      </div>

      <ul aria-label="Reportes" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {REPORTES.map((reporte) => (
          <li key={reporte.clave}>
            <Link
              href={`/reportes/${reporte.clave}`}
              className="flex h-full min-h-11 gap-3 rounded-lg border p-4 hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <ChartColumn className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
              <span className="space-y-1">
                <span className="block font-medium">{reporte.titulo}</span>
                <span className="block text-sm text-muted-foreground">{reporte.descripcion}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

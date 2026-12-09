import Link from 'next/link';

import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { formatearEntero } from '@/lib/formato';
import type { ContadorDeAlertas } from '@/server/consultas/alertas';

/**
 * Alertas activas por tipo (F.6, I.1; docs/06-modulos-y-pantallas.md, módulo 8): cada tipo con su
 * total y su severidad, y el enlace al centro de alertas filtrado por ese tipo. Lo usan el centro de
 * alertas e Inicio.
 */
export function ContadoresDeAlertas({ contadores }: { contadores: readonly ContadorDeAlertas[] }) {
  if (contadores.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No hay alertas activas en las unidades a su cargo.
      </p>
    );
  }
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {contadores.map((contador) => (
        <li key={contador.tipo}>
          <Link
            href={`/alertas?tipo=${contador.tipo}`}
            className="flex h-full flex-col gap-2 rounded-lg border p-4 hover:bg-muted"
          >
            <span className="text-sm font-medium">{contador.nombre}</span>
            <span className="text-2xl font-semibold">{formatearEntero(contador.total)}</span>
            <EtiquetaEstado
              etiqueta={contador.severidad.etiqueta}
              tono={contador.severidad.tono}
              className="self-start"
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}

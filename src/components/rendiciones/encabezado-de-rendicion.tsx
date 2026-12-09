import type { ReactNode } from 'react';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import {
  NavegacionDeSecciones,
  seccionesDeFicha,
} from '@/components/comunes/navegacion-de-secciones';
import type { TonoDeEstado } from '@/lib/estados';

/**
 * Encabezado del detalle de una rendición (E.1): folio, estado, las acciones que correspondan y las
 * pestañas «Gastos» e «Historial».
 */
export function EncabezadoDeRendicion({
  rendicion,
  actual,
  acciones,
}: {
  rendicion: { id: string; folio: string; estado: { etiqueta: string; tono: TonoDeEstado } };
  /** Ruta de la pestaña que se está viendo. */
  actual: string;
  /** Botones de la pestaña «Gastos», como «Agregar gasto» y «Anular». */
  acciones?: ReactNode;
}) {
  const ruta = `/rendiciones/${rendicion.id}`;
  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/rendiciones">Volver a Rendición de gastos</EnlaceDeRegreso>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">Rendición de gastos</p>
          <h1 className="text-2xl font-semibold">{rendicion.folio}</h1>
          <EtiquetaEstado etiqueta={rendicion.estado.etiqueta} tono={rendicion.estado.tono} />
        </div>
        {actual === ruta && acciones && <div className="flex flex-wrap gap-2">{acciones}</div>}
      </div>
      <NavegacionDeSecciones
        etiqueta="Secciones de la rendición"
        secciones={seccionesDeFicha(ruta, 'Gastos')}
        actual={actual}
      />
    </div>
  );
}

import type { ReactNode } from 'react';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { NavegacionDeSecciones, type Seccion } from '@/components/comunes/navegacion-de-secciones';
import type { TonoDeEstado } from '@/lib/estados';

/**
 * Pestañas del detalle de una rendición (docs/06-modulos-y-pantallas.md, sección 5). «Documentos»
 * (E.6, T4.3) aparece a quien tiene `documentos.ver`.
 */
function seccionesDeLaRendicion(ruta: string, conDocumentos: boolean): Seccion[] {
  return [
    { titulo: 'Gastos', href: ruta },
    ...(conDocumentos ? [{ titulo: 'Documentos', href: `${ruta}/documentos` }] : []),
    { titulo: 'Historial', href: `${ruta}/historial` },
  ];
}

/**
 * Encabezado del detalle de una rendición (E.1): folio, estado, las acciones que correspondan y las
 * pestañas «Gastos», «Documentos» e «Historial».
 */
export function EncabezadoDeRendicion({
  rendicion,
  actual,
  conDocumentos,
  acciones,
}: {
  rendicion: { id: string; folio: string; estado: { etiqueta: string; tono: TonoDeEstado } };
  /** Ruta de la pestaña que se está viendo. */
  actual: string;
  /** Si el usuario tiene `documentos.ver`: muestra la pestaña «Documentos». */
  conDocumentos: boolean;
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
        secciones={seccionesDeLaRendicion(ruta, conDocumentos)}
        actual={actual}
      />
    </div>
  );
}

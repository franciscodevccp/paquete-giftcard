import type { ReactNode } from 'react';

import { BotonImprimir } from '@/components/comunes/boton-imprimir';
import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import {
  NavegacionDeSecciones,
  seccionesDeFicha,
} from '@/components/comunes/navegacion-de-secciones';
import type { TonoDeEstado } from '@/lib/estados';
import { tienePermiso } from '@/server/permisos/verificar';
import { obtenerContextoDeUsuario } from '@/server/sesion';

/**
 * Encabezado del detalle de una asignación (D.1): folio, estado, «Imprimir», las acciones que
 * correspondan y las pestañas «Detalle», «Documentos» (T8.1, a quien tiene `documentos.ver`) e
 * «Historial».
 */
export async function EncabezadoDeAsignacion({
  asignacion,
  actual,
  acciones,
}: {
  asignacion: { id: string; folio: string; estado?: { etiqueta: string; tono: TonoDeEstado } };
  /** Ruta de la pestaña que se está viendo. */
  actual: string;
  /** Botones de la pestaña «Detalle», como «Anular asignación». */
  acciones?: ReactNode;
}) {
  const ruta = `/asignaciones/${asignacion.id}`;
  const usuario = await obtenerContextoDeUsuario();
  const secciones = seccionesDeFicha(ruta, 'Detalle');
  if (usuario !== null && tienePermiso(usuario, 'documentos.ver')) {
    secciones.splice(1, 0, { titulo: 'Documentos', href: `${ruta}/documentos` });
  }
  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <EnlaceDeRegreso href="/asignaciones">Volver a Asignaciones</EnlaceDeRegreso>
      </div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">Asignación de tarjetas</p>
          <h1 className="text-2xl font-semibold">{asignacion.folio}</h1>
          {asignacion.estado && (
            <EtiquetaEstado etiqueta={asignacion.estado.etiqueta} tono={asignacion.estado.tono} />
          )}
        </div>
        {actual === ruta && (
          <div className="flex flex-wrap gap-2 print:hidden">
            <BotonImprimir />
            {acciones}
          </div>
        )}
      </div>
      <div className="print:hidden">
        <NavegacionDeSecciones
          etiqueta="Secciones de la asignación"
          secciones={secciones}
          actual={actual}
        />
      </div>
    </div>
  );
}

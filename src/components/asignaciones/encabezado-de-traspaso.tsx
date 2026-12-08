import { BotonImprimir } from '@/components/comunes/boton-imprimir';
import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import {
  NavegacionDeSecciones,
  seccionesDeFicha,
} from '@/components/comunes/navegacion-de-secciones';
import type { TonoDeEstado } from '@/lib/estados';

/**
 * Encabezado del comprobante de un traspaso de custodia (D.6): folio, estado, «Imprimir» y las
 * pestañas «Comprobante» e «Historial».
 */
export function EncabezadoDeTraspaso({
  traspaso,
  actual,
}: {
  traspaso: { id: string; folio: string; estado?: { etiqueta: string; tono: TonoDeEstado } };
  /** Ruta de la pestaña que se está viendo. */
  actual: string;
}) {
  const ruta = `/asignaciones/traspasos/${traspaso.id}`;
  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <EnlaceDeRegreso href="/asignaciones/traspasos">
          Volver a Traspasos de custodia
        </EnlaceDeRegreso>
      </div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">Comprobante de traspaso de custodia</p>
          <h1 className="text-2xl font-semibold">{traspaso.folio}</h1>
          {traspaso.estado && (
            <EtiquetaEstado etiqueta={traspaso.estado.etiqueta} tono={traspaso.estado.tono} />
          )}
        </div>
        {actual === ruta && <BotonImprimir />}
      </div>
      <div className="print:hidden">
        <NavegacionDeSecciones
          etiqueta="Secciones del traspaso"
          secciones={seccionesDeFicha(ruta, 'Comprobante')}
          actual={actual}
        />
      </div>
    </div>
  );
}

import { PLANTILLAS_DE_DOCUMENTO, type PlantillaDeDocumento } from '@/lib/documentos';
import { db } from '@/server/db';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { estaEnAlcance } from '@/server/permisos/verificar';

export type DocumentoParaDescargar = {
  plantilla: PlantillaDeDocumento;
  titulo: string;
  /** El documento emitido, o null mientras se genera o si falló: la pantalla dice «Pendiente». */
  emitido: { id: string; codigo: string; emitidoEn: Date } | null;
};

/**
 * La sección «Documentos» del detalle de una asignación, de un traspaso o, desde T4.4, de una
 * rendición enviada (O.4, D.5, RN-48): sus documentos generados, en el orden de las plantillas
 * pedidas. Solo para quien tiene `documentos.descargar` sobre la unidad de origen o la de destino
 * del registro (la de la rendición); si no, null y la sección no se muestra.
 */
export async function documentosParaDescargar(
  usuario: ContextoDeUsuario,
  registro: { asignacionId: string } | { traspasoId: string } | { rendicionId: string },
  rutas: readonly string[],
  plantillas: readonly PlantillaDeDocumento[],
): Promise<DocumentoParaDescargar[] | null> {
  if (!rutas.some((ruta) => estaEnAlcance(usuario, 'documentos.descargar', ruta))) return null;
  const documentos = await db.documento.findMany({
    where: { ...registro, plantilla: { in: [...plantillas] } },
    select: { id: true, plantilla: true, codigoVerificacion: true, subidoEn: true },
  });
  return plantillas.map((plantilla) => {
    const documento = documentos.find((candidato) => candidato.plantilla === plantilla);
    return {
      plantilla,
      titulo: PLANTILLAS_DE_DOCUMENTO[plantilla].titulo,
      emitido: documento?.codigoVerificacion
        ? { id: documento.id, codigo: documento.codigoVerificacion, emitidoEn: documento.subidoEn }
        : null,
    };
  });
}

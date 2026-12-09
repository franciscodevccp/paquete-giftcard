import { claveDelMes, nombreDelMes } from '@/lib/mantenciones';
import type { ContextoDeServicio } from '@/server/acciones/cliente';
import { ErrorNoEncontrado } from '@/server/errores';
import { huellaDelContenido } from '@/server/pdf/autenticidad';
import {
  generarPdfDelInforme,
  type ContenidoDelInforme,
} from '@/server/pdf/informe-de-disponibilidad';

/**
 * Descarga del informe mensual de disponibilidad en PDF (K.15): lo ve todo usuario con
 * `soporte.crear_ticket`, con cualquier alcance, porque la disponibilidad vale para toda la
 * institución. El PDF se arma con el contenido guardado al generar el informe, que debe coincidir
 * con su huella; si no coincide, el informe no se entrega.
 */
export async function descargarInformeDeDisponibilidad(
  { id }: { id: string },
  ctx: ContextoDeServicio,
): Promise<{ contenido: Uint8Array<ArrayBuffer>; nombre: string; mime: string }> {
  const informe = await ctx.tx.informeDisponibilidad.findUnique({
    where: { id },
    select: { id: true, anio: true, mes: true, contenido: true, huellaContenido: true },
  });
  if (!informe) throw new ErrorNoEncontrado(`Informe de disponibilidad ${id} inexistente`);
  if (huellaDelContenido(informe.contenido) !== informe.huellaContenido) {
    throw new ErrorNoEncontrado(`El contenido del informe ${id} no coincide con su huella`);
  }
  const mes = { anio: informe.anio, mes: informe.mes };
  // La huella coincide: el contenido es el que se guardó al generar el informe.
  const contenido = informe.contenido as unknown as ContenidoDelInforme;
  const pdf = await generarPdfDelInforme(contenido, informe.huellaContenido);
  ctx.anotarEvento({
    descripcion: `Descargó el informe de disponibilidad de ${nombreDelMes(mes)}`,
    entidadTipo: 'InformeDisponibilidad',
    entidadId: informe.id,
    entidadFolio: nombreDelMes(mes),
    datosDespues: { formato: 'PDF' },
  });
  return {
    contenido: pdf,
    nombre: `informe-de-disponibilidad-${claveDelMes(mes)}.pdf`,
    mime: 'application/pdf',
  };
}

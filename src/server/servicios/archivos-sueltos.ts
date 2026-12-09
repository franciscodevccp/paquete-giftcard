import { almacen } from '@/server/almacenamiento';
import { db } from '@/server/db';

/**
 * Borra del almacén un archivo cuyo documento no llegó a guardarse, porque la operación que lo
 * registraba no se confirmó (docs/08-seguridad.md, «Archivos sueltos»). Antes comprueba que el
 * documento no exista: el archivo de un documento guardado nunca se borra (RN-101).
 */
export async function eliminarArchivoSuelto(clave: string): Promise<void> {
  const documento = await db.documento.findUnique({
    where: { claveAlmacen: clave },
    select: { id: true },
  });
  if (documento) return;
  await almacen().eliminar(clave);
}

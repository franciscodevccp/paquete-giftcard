import {
  NOMBRES_DEL_ORIGEN_DE_CARGA,
  TIPOS_DE_ARCHIVO,
  type NuevaVersionDeDocumento,
} from '@/lib/documentos';
import type { ContextoDeServicio } from '@/server/acciones/cliente';
import { almacen, nuevaClaveDeAlmacen } from '@/server/almacenamiento';
import { leerParametros } from '@/server/parametros';

import { contenidoDe } from './archivos-de-carga';
import { prepararArchivo, type GiroDeFoto } from './archivos-de-documentos';
import { eliminarArchivoSuelto } from './archivos-sueltos';
import {
  PERMISO_PARA_CARGAR,
  cambiarSiSigueVigente,
  destinoParaCambiar,
  exigirVigente,
  leerDocumentoParaCambiar,
} from './documentos-cargados';

/**
 * «Nueva versión» de un documento (I.8, RN-101; docs/05-reglas-de-negocio.md, sección 7): el archivo
 * nuevo pasa por las reglas de la carga (RN-97 a RN-100) y conserva el tipo de documento y el
 * registro de la versión anterior. La de una tarjeta la da quien tiene `documentos.cargar` sobre la
 * unidad que la custodia; la de un respaldo, solo quien rinde, en borrador (`documentos-cargados.ts`).
 *
 * En la misma transacción, la versión anterior pasa a «Reemplazado» y la nueva nace «Vigente», con la
 * raíz de la anterior, el número siguiente y el motivo: la base exige una sola vigente por raíz. Si
 * otra persona reemplazó o anuló el documento mientras tanto, pide recargar. El archivo anterior
 * sigue en el almacén, con su huella: ninguna versión se borra.
 */
export async function nuevaVersionDeDocumento(
  entrada: NuevaVersionDeDocumento,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<{ id: string }> {
  const anterior = await leerDocumentoParaCambiar(ctx, entrada.documentoId);
  const destino = await destinoParaCambiar(ctx, anterior, PERMISO_PARA_CARGAR);
  await exigirVigente(ctx, anterior, 'VERSION');

  const { 'documento.tamano_max_mb': maximoMb } = await leerParametros(
    ['documento.tamano_max_mb'],
    ctx.tx,
  );
  const giro = Number(entrada.giro) as GiroDeFoto;
  const archivo = await prepararArchivo(await contenidoDe(entrada.archivo), maximoMb, { giro });

  // Primero sale la anterior: el índice de una sola vigente por raíz no admite dos a la vez.
  await cambiarSiSigueVigente(ctx, anterior.id, { estado: 'REEMPLAZADO', esVersionVigente: false });

  const numeroVersion = anterior.numeroVersion + 1;
  const clave = nuevaClaveDeAlmacen(ahora);
  const nueva = await ctx.tx.documento.create({
    data: {
      raizId: anterior.raizId,
      numeroVersion,
      motivoVersion: entrada.motivo,
      tipoDocumentalId: anterior.tipoDocumentalId,
      origen: entrada.origen,
      nombreOriginal: archivo.nombre,
      mime: archivo.mime,
      tamanoBytes: archivo.tamanoBytes,
      sha256: archivo.sha256,
      claveAlmacen: clave,
      ...destino.vinculos,
      unidadId: destino.unidadId,
      subidoPorId: ctx.usuario.id,
      subidoEn: ahora,
    },
    select: { id: true },
  });
  ctx.alDeshacer?.(() => eliminarArchivoSuelto(clave));
  await almacen().guardar(clave, archivo.contenido);

  ctx.anotarEvento({
    descripcion: `Cargó la versión ${numeroVersion} ${destino.delQue} «${anterior.nombreOriginal}» ${destino.donde}`,
    entidadTipo: 'Documento',
    entidadId: nueva.id,
    entidadFolio: destino.folio,
    datosAntes: { version: anterior.numeroVersion, documento: anterior.nombreOriginal },
    datosDespues: {
      version: numeroVersion,
      documento: archivo.nombre,
      motivo: entrada.motivo,
      tipoDocumental: anterior.tipoDocumental.nombre,
      ...destino.datos,
      tipoDeArchivo: TIPOS_DE_ARCHIVO[archivo.mime].nombre,
      tamanoEnBytes: archivo.tamanoBytes,
      sha256: archivo.sha256,
      origenDelArchivo: NOMBRES_DEL_ORIGEN_DE_CARGA[entrada.origen],
      ...(giro !== 0 && { giroDeLaFoto: `${giro}°` }),
    },
  });
  return { id: nueva.id };
}

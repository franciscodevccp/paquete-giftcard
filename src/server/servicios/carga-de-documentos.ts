import { TIPOS_DE_ARCHIVO, type CargaDeDocumento } from '@/lib/documentos';
import type { ContextoDeServicio } from '@/server/acciones/cliente';
import { almacen, nuevaClaveDeAlmacen } from '@/server/almacenamiento';
import { exigirTopeDiarioDeSubidas } from '@/server/demo/topes';
import { ErrorDeValidacion, ErrorNoEncontrado } from '@/server/errores';
import { leerParametros } from '@/server/parametros';
import { estaEnAlcance } from '@/server/permisos/verificar';

import { contenidoDe } from './archivos-de-carga';
import { prepararArchivo } from './archivos-de-documentos';
import { eliminarArchivoSuelto } from './archivos-sueltos';
import { exigirValorDeCatalogo } from './catalogos';

/** Cómo llegó el archivo, como se muestra en la bitácora. */
const NOMBRES_DEL_ORIGEN = {
  CARGA: 'Archivo del equipo',
  CAMARA: 'Cámara del teléfono',
} as const satisfies Record<CargaDeDocumento['origen'], string>;

/**
 * «Cargar documento» (E.4, E.5, I.5; RN-97 a RN-102; docs/05-reglas-de-negocio.md, sección 7).
 * Hasta que existan las rendiciones (T4.2), el documento se carga en una tarjeta, con
 * `documentos.cargar` sobre la unidad que la custodia: fuera de ella, «no encontrado». El tipo de
 * documento es un valor activo de su catálogo, salvo «Archivo de carga», que es de los lotes. El
 * archivo se comprueba por su contenido, las imágenes se guardan sin metadatos, y la huella es la
 * del archivo guardado. El documento nace «Vigente», como versión 1 de sí mismo.
 *
 * El archivo se guarda dentro de la operación: si la transacción no se confirma, el cliente de
 * acciones lo borra del almacén, porque nunca llegó a ser un documento.
 */
export async function cargarDocumento(
  entrada: CargaDeDocumento,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<{ id: string }> {
  const tarjeta = await ctx.tx.tarjeta.findUnique({
    where: { id: entrada.vinculoId },
    select: {
      id: true,
      identificador: true,
      unidadCustodiaId: true,
      unidadCustodia: { select: { ruta: true } },
    },
  });
  if (!tarjeta || !estaEnAlcance(ctx.usuario, 'documentos.cargar', tarjeta.unidadCustodia.ruta)) {
    throw new ErrorNoEncontrado(
      `Tarjeta ${entrada.vinculoId} inexistente o fuera del alcance de documentos.cargar`,
    );
  }

  const tipo = await exigirValorDeCatalogo(ctx.tx, {
    clave: 'TIPO_DOCUMENTAL',
    id: entrada.tipoDocumentalId,
    campo: 'tipoDocumentalId',
  });
  if (tipo.codigo === 'ARCHIVO_DE_CARGA') {
    throw new ErrorDeValidacion({ tipoDocumentalId: ['Elija un valor de la lista.'] });
  }

  const { 'documento.tamano_max_mb': maximoMb } = await leerParametros(
    ['documento.tamano_max_mb'],
    ctx.tx,
  );
  const archivo = await prepararArchivo(await contenidoDe(entrada.archivo), maximoMb);
  await exigirTopeDiarioDeSubidas(ctx.tx, archivo.tamanoBytes, ahora);

  const clave = nuevaClaveDeAlmacen(ahora);
  const documento = await ctx.tx.documento.create({
    data: {
      tipoDocumentalId: tipo.id,
      origen: entrada.origen,
      nombreOriginal: archivo.nombre,
      mime: archivo.mime,
      tamanoBytes: archivo.tamanoBytes,
      sha256: archivo.sha256,
      claveAlmacen: clave,
      tarjetaId: tarjeta.id,
      unidadId: tarjeta.unidadCustodiaId,
      subidoPorId: ctx.usuario.id,
      subidoEn: ahora,
    },
    select: { id: true },
  });
  ctx.alDeshacer?.(() => eliminarArchivoSuelto(clave));
  await almacen().guardar(clave, archivo.contenido);

  ctx.anotarEvento({
    descripcion: `Cargó el documento «${archivo.nombre}» (${tipo.nombre}) en la tarjeta ${tarjeta.identificador}`,
    entidadTipo: 'Documento',
    entidadId: documento.id,
    entidadFolio: tarjeta.identificador,
    datosDespues: {
      documento: archivo.nombre,
      tipoDocumental: tipo.nombre,
      identificador: tarjeta.identificador,
      tipoDeArchivo: TIPOS_DE_ARCHIVO[archivo.mime].nombre,
      tamanoEnBytes: archivo.tamanoBytes,
      sha256: archivo.sha256,
      origenDelArchivo: NOMBRES_DEL_ORIGEN[entrada.origen],
    },
  });
  return { id: documento.id };
}

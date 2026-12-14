import type { Prisma } from '@/generated/prisma/client';
import { normalizarCodigoDeVerificacion } from '@/lib/documentos';
import type { TonoDeEstado } from '@/lib/estados';
import { periodoEnChile } from '@/lib/fechas';
import { formatearFecha, formatearMonto } from '@/lib/formato';
import type { ConfiguracionDeListado, ParametrosDeListado } from '@/lib/listados';
import {
  ESTADOS_DE_DOCUMENTO,
  formatoDeDocumento,
  type VistaDeDocumento,
} from '@/lib/repositorio-de-documentos';
import { normalizarIdentificador } from '@/lib/tarjetas';
import { db } from '@/server/db';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import {
  estaEnAlcance,
  exigirPermiso,
  tienePermiso,
  unidadesEnAlcance,
} from '@/server/permisos/verificar';

import { documentosDeLasTarjetas, documentosVisibles } from './visibilidad-de-documentos';
import { tarjetasVisibles } from './visibilidad-de-tarjetas';

/**
 * Repositorio de documentos (T8.1: I.5, I.6, I.7; docs/06-modulos-y-pantallas.md, sección 9): el
 * listado `/documentos` y las pestañas «Documentos» de la tarjeta y de la asignación. Muestran la
 * versión vigente de cada documento que el usuario ve con `documentos.ver`, con el alcance de su
 * registro filtrado dentro de la consulta (`documentosVisibles`), y ofrecen descargar solo los que
 * puede descargar. Los respaldos de una rendición y de sus gastos (T4.3) se filtran por su folio.
 */

const PERMISO_PARA_VER: ClaveDePermiso = 'documentos.ver';
const PERMISO_PARA_DESCARGAR: ClaveDePermiso = 'documentos.descargar';

type Opcion = { valor: string; etiqueta: string };

const nombreDe = (unidad: { codigo: string; nombre: string }) =>
  `${unidad.codigo} · ${unidad.nombre}`;

export const LISTADO_DE_DOCUMENTOS = {
  ordenes: ['fecha', 'nombre', 'tamano'],
  ordenPorDefecto: 'fecha',
  direccionPorDefecto: 'desc',
  filtros: {
    /** Tipo de documento (catálogo «Tipos de documento»). */
    tipo: 'identificador',
    /** Unidad del documento: la del registro al que está vinculado. */
    unidad: 'identificador',
    /** Identificador de una tarjeta: trae su expediente. */
    tarjeta: 'texto',
    /** Folio de una rendición: trae sus respaldos, los generales y los de sus gastos. */
    rendicion: 'texto',
    desde: 'dia',
    hasta: 'dia',
  },
} as const satisfies ConfiguracionDeListado<string, string>;

/** Pestañas «Documentos» de la tarjeta y de la asignación: búsqueda, orden y paginación. */
export const LISTADO_DE_DOCUMENTOS_DEL_REGISTRO = {
  ordenes: LISTADO_DE_DOCUMENTOS.ordenes,
  ordenPorDefecto: LISTADO_DE_DOCUMENTOS.ordenPorDefecto,
  direccionPorDefecto: LISTADO_DE_DOCUMENTOS.direccionPorDefecto,
} as const satisfies ConfiguracionDeListado<string, never>;

export type OrdenDeDocumentos = (typeof LISTADO_DE_DOCUMENTOS.ordenes)[number];
export type FiltroDeDocumentos = keyof typeof LISTADO_DE_DOCUMENTOS.filtros;
/** La búsqueda (`q`) es por el nombre del archivo o por el código de verificación completo. */
export type ParametrosDeDocumentos = ParametrosDeListado<OrdenDeDocumentos, FiltroDeDocumentos>;

/** El registro al que pertenece un documento, con el enlace a su pantalla si el usuario la ve. */
export type RegistroDelDocumento = { etiqueta: string; enlace: string | null };

export type FilaDeDocumento = {
  id: string;
  nombre: string;
  /** Tipo de documento: «Boleta», «Comprobante», «Archivo de carga»… */
  tipo: string;
  /** Tipo de archivo: «PDF», «JPEG», «CSV»… */
  formato: string;
  /** Vista previa en la página: una imagen, un PDF o ninguna (un archivo de carga). */
  vista: VistaDeDocumento;
  tamanoBytes: number;
  /** Huella SHA-256 del archivo guardado (RN-100). */
  sha256: string;
  subidoEn: Date;
  /** Quién lo cargó, o quién registró el hecho en un documento generado; «Plataforma» si nadie. */
  subidoPor: string;
  unidad: string;
  estado: { etiqueta: string; tono: TonoDeEstado };
  /** Código de verificación de un documento generado (O.4). */
  codigoVerificacion: string | null;
  registro: RegistroDelDocumento;
  /** Si el usuario tiene `documentos.descargar` sobre el registro del documento. */
  puedeDescargar: boolean;
};

/** Documentos vinculados a un registro: la pestaña «Documentos» de una tarjeta o una asignación. */
export type VinculoDelDocumento = { tarjetaId: string } | { asignacionId: string };

function ordenDeDocumentos(
  orden: OrdenDeDocumentos,
  direccion: 'asc' | 'desc',
): Prisma.DocumentoOrderByWithRelationInput[] {
  if (orden === 'nombre') return [{ nombreOriginal: direccion }, { id: direccion }];
  if (orden === 'tamano') return [{ tamanoBytes: direccion }, { id: direccion }];
  return [{ subidoEn: direccion }, { id: direccion }];
}

function condicionDelListado(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeDocumentos,
  vinculo?: VinculoDelDocumento,
): Prisma.DocumentoWhereInput {
  const { busqueda, filtros } = parametros;
  const codigo = busqueda ? normalizarCodigoDeVerificacion(busqueda) : null;
  const tarjeta = filtros.tarjeta ? normalizarIdentificador(filtros.tarjeta) : '';
  // El folio se escribe como sea: sin espacios y en mayúsculas, como el identificador de la tarjeta.
  const rendicion = filtros.rendicion ? normalizarIdentificador(filtros.rendicion) : '';
  return {
    AND: [
      documentosVisibles(usuario, PERMISO_PARA_VER),
      // Una fila por documento: sus versiones anteriores se ven en su ficha (T8.2).
      { esVersionVigente: true },
      !vinculo
        ? {}
        : 'tarjetaId' in vinculo
          ? documentosDeLasTarjetas({ id: vinculo.tarjetaId })
          : { asignacionId: vinculo.asignacionId },
      busqueda
        ? {
            OR: [
              { nombreOriginal: { contains: busqueda, mode: 'insensitive' } },
              ...(codigo ? [{ codigoVerificacion: codigo }] : []),
            ],
          }
        : {},
      filtros.tipo ? { tipoDocumentalId: filtros.tipo } : {},
      filtros.unidad ? { unidadId: filtros.unidad } : {},
      tarjeta ? documentosDeLasTarjetas({ identificador: tarjeta }) : {},
      rendicion ? { rendicion: { folio: rendicion } } : {},
      filtros.desde || filtros.hasta
        ? { subidoEn: periodoEnChile(filtros.desde, filtros.hasta) }
        : {},
    ],
  };
}

const RUTA = { select: { ruta: true } } as const;

export const SELECCION_DE_DOCUMENTO = {
  id: true,
  nombreOriginal: true,
  mime: true,
  tamanoBytes: true,
  sha256: true,
  subidoEn: true,
  estado: true,
  codigoVerificacion: true,
  tipoDocumental: { select: { nombre: true } },
  unidad: { select: { codigo: true, nombre: true } },
  subidoPor: { select: { name: true } },
  tarjeta: { select: { id: true, identificador: true } },
  asignacion: { select: { id: true, folio: true, unidadOrigen: RUTA, unidadDestino: RUTA } },
  traspaso: { select: { id: true, folio: true, unidadOrigen: RUTA, unidadDestino: RUTA } },
  loteCarga: { select: { id: true, creadoEn: true, unidad: RUTA } },
  rendicion: { select: { id: true, folio: true, unidad: RUTA } },
  gasto: { select: { id: true, monto: true } },
} as const satisfies Prisma.DocumentoSelect;

type DocumentoLeido = Prisma.DocumentoGetPayload<{ select: typeof SELECCION_DE_DOCUMENTO }>;

/**
 * El registro al que pertenece el documento. El enlace se ofrece si el usuario ve esa pantalla: la
 * asignación o el traspaso, con `asignaciones.ver` sobre su unidad de origen o la de destino; la
 * tarjeta, si la ve con `tarjetas.ver`; la rendición o la página del gasto, con `rendiciones.ver`
 * sobre la unidad de la rendición; el lote, con las tarjetas del listado filtradas por él.
 */
function registroDe(
  usuario: ContextoDeUsuario,
  documento: DocumentoLeido,
  tarjetasQueVe: ReadonlySet<string>,
): RegistroDelDocumento {
  const veElRegistro = (registro: {
    unidadOrigen: { ruta: string };
    unidadDestino: { ruta: string };
  }) =>
    [registro.unidadOrigen.ruta, registro.unidadDestino.ruta].some((ruta) =>
      estaEnAlcance(usuario, 'asignaciones.ver', ruta),
    );
  const { asignacion, traspaso, tarjeta, rendicion, gasto, loteCarga } = documento;
  if (asignacion) {
    return {
      etiqueta: `Asignación ${asignacion.folio}`,
      enlace: veElRegistro(asignacion) ? `/asignaciones/${asignacion.id}` : null,
    };
  }
  if (traspaso) {
    return {
      etiqueta: `Traspaso de custodia ${traspaso.folio}`,
      enlace: veElRegistro(traspaso) ? `/asignaciones/traspasos/${traspaso.id}` : null,
    };
  }
  if (tarjeta) {
    return {
      etiqueta: `Tarjeta ${tarjeta.identificador}`,
      enlace: tarjetasQueVe.has(tarjeta.id) ? `/tarjetas/${tarjeta.id}` : null,
    };
  }
  if (rendicion) {
    const veLaRendicion = estaEnAlcance(usuario, 'rendiciones.ver', rendicion.unidad.ruta);
    const ruta = `/rendiciones/${rendicion.id}`;
    return gasto
      ? {
          etiqueta: `Gasto de ${formatearMonto(gasto.monto)} de la rendición ${rendicion.folio}`,
          enlace: veLaRendicion ? `${ruta}/gastos/${gasto.id}` : null,
        }
      : { etiqueta: `Rendición ${rendicion.folio}`, enlace: veLaRendicion ? ruta : null };
  }
  if (loteCarga) {
    return {
      etiqueta: `Lote de carga del ${formatearFecha(loteCarga.creadoEn)}`,
      enlace: estaEnAlcance(usuario, 'tarjetas.ver', loteCarga.unidad.ruta)
        ? `/tarjetas?lote=${loteCarga.id}`
        : null,
    };
  }
  return { etiqueta: '—', enlace: null };
}

/** De los documentos de la página, los que el usuario puede descargar. */
async function descargables(usuario: ContextoDeUsuario, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0 || !tienePermiso(usuario, PERMISO_PARA_DESCARGAR)) return new Set();
  const filas = await db.documento.findMany({
    where: { AND: [{ id: { in: ids } }, documentosVisibles(usuario, PERMISO_PARA_DESCARGAR)] },
    select: { id: true },
  });
  return new Set(filas.map((fila) => fila.id));
}

/** De las tarjetas de la página, las que el usuario ve con `tarjetas.ver`. */
async function tarjetasConFicha(usuario: ContextoDeUsuario, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0 || !tienePermiso(usuario, 'tarjetas.ver')) return new Set();
  const filas = await db.tarjeta.findMany({
    where: { AND: [{ id: { in: ids } }, tarjetasVisibles(usuario, 'tarjetas.ver')] },
    select: { id: true },
  });
  return new Set(filas.map((fila) => fila.id));
}

/**
 * Documentos que el usuario ve, con la búsqueda, los filtros y el orden pedidos, de a una página. Con
 * `vinculo`, solo los de esa tarjeta (su expediente) o los de esa asignación.
 */
export async function listarDocumentos(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeDocumentos,
  vinculo?: VinculoDelDocumento,
): Promise<{ filas: FilaDeDocumento[]; total: number }> {
  exigirPermiso(usuario, PERMISO_PARA_VER);
  const where = condicionDelListado(usuario, parametros, vinculo);
  const [total, documentos] = await Promise.all([
    db.documento.count({ where }),
    db.documento.findMany({
      where,
      orderBy: ordenDeDocumentos(parametros.orden, parametros.direccion),
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: SELECCION_DE_DOCUMENTO,
    }),
  ]);
  return { total, filas: await aFilasDeDocumento(usuario, documentos) };
}

/**
 * Las filas de documentos leídos con `SELECCION_DE_DOCUMENTO`, que el usuario ve: su registro con el
 * enlace a su pantalla, si la ve, y si puede descargarlos. Las usan el listado y la ficha.
 */
export async function aFilasDeDocumento(
  usuario: ContextoDeUsuario,
  documentos: readonly DocumentoLeido[],
): Promise<FilaDeDocumento[]> {
  const [paraDescargar, tarjetasQueVe] = await Promise.all([
    descargables(
      usuario,
      documentos.map((documento) => documento.id),
    ),
    tarjetasConFicha(
      usuario,
      documentos.flatMap((documento) => (documento.tarjeta ? [documento.tarjeta.id] : [])),
    ),
  ]);
  return documentos.map((documento) => ({
    id: documento.id,
    nombre: documento.nombreOriginal,
    tipo: documento.tipoDocumental.nombre,
    ...formatoDeDocumento(documento.mime),
    tamanoBytes: documento.tamanoBytes,
    sha256: documento.sha256,
    subidoEn: documento.subidoEn,
    subidoPor: documento.subidoPor?.name ?? 'Plataforma',
    unidad: nombreDe(documento.unidad),
    estado: ESTADOS_DE_DOCUMENTO[documento.estado],
    codigoVerificacion: documento.codigoVerificacion,
    registro: registroDe(usuario, documento, tarjetasQueVe),
    puedeDescargar: paraDescargar.has(documento.id),
  }));
}

/**
 * Opciones de los filtros del repositorio: todos los tipos de documento, también los desactivados,
 * que pueden tener los documentos antiguos, y las unidades del alcance de `documentos.ver`.
 */
export async function opcionesDelRepositorio(
  usuario: ContextoDeUsuario,
): Promise<{ tipos: Opcion[]; unidades: Opcion[] }> {
  exigirPermiso(usuario, PERMISO_PARA_VER);
  const [tipos, unidades] = await Promise.all([
    db.itemCatalogo.findMany({
      where: { catalogo: { clave: 'TIPO_DOCUMENTAL' } },
      orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
      select: { id: true, nombre: true, activo: true },
    }),
    db.unidadOrganizacional.findMany({
      where: unidadesEnAlcance(usuario, PERMISO_PARA_VER),
      orderBy: { codigo: 'asc' },
      select: { id: true, codigo: true, nombre: true },
    }),
  ]);
  return {
    tipos: tipos.map((tipo) => ({
      valor: tipo.id,
      etiqueta: tipo.activo ? tipo.nombre : `${tipo.nombre} (desactivado)`,
    })),
    unidades: unidades.map((unidad) => ({ valor: unidad.id, etiqueta: nombreDe(unidad) })),
  };
}

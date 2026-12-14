import { z } from 'zod';

import type { Prisma } from '@/generated/prisma/client';
import {
  NOMBRES_DEL_ORIGEN_DE_CARGA,
  TIPOS_DE_ARCHIVO,
  esTipoDeArchivo,
  type VinculoDeCarga,
} from '@/lib/documentos';
import type { TonoDeEstado } from '@/lib/estados';
import type { ConfiguracionDeListado, ParametrosDeListado } from '@/lib/listados';
import type { TipoDeDocumento } from '@/lib/rendiciones';
import { ESTADOS_DE_DOCUMENTO } from '@/lib/repositorio-de-documentos';
import { db } from '@/server/db';
import { entorno } from '@/server/entorno';
import { leerParametros } from '@/server/parametros';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { estaEnAlcance, exigirPermiso, unidadesEnAlcance } from '@/server/permisos/verificar';

import { etiquetasDeEstados, type EtiquetaDeEstado } from './estados';

/**
 * Respaldos de una rendición (E.4 a E.6, O.5; supuestos de T4.3 en docs/05): los generales de la
 * rendición y los de cada gasto. La pantalla se ve con `rendiciones.ver` sobre la unidad de la
 * rendición; la lista de respaldos, con `documentos.ver`, y cada descarga, con
 * `documentos.descargar`. Los carga quien rinde, en borrador, con `documentos.cargar`.
 */

const PERMISO_PARA_VER_LA_RENDICION: ClaveDePermiso = 'rendiciones.ver';
const PERMISO_PARA_VER: ClaveDePermiso = 'documentos.ver';
const PERMISO_PARA_DESCARGAR: ClaveDePermiso = 'documentos.descargar';
const PERMISO_PARA_CARGAR: ClaveDePermiso = 'documentos.cargar';

const ESTADO_DESCONOCIDO: EtiquetaDeEstado = { etiqueta: '', tono: 'neutro' };

function etiquetaDe(etiquetas: Map<string, EtiquetaDeEstado>, codigo: string) {
  return etiquetas.get(codigo) ?? { ...ESTADO_DESCONOCIDO, etiqueta: codigo };
}

function esIdentificador(id: string): boolean {
  return z.uuid().safeParse(id).success;
}

/** Tipo de documento que se propone para el respaldo de un gasto: el que declara el gasto (E.5). */
const TIPO_DOCUMENTAL_DEL_GASTO = {
  BOLETA: 'BOLETA',
  FACTURA: 'FACTURA',
  COMPROBANTE: 'COMPROBANTE',
  OTRO: 'OTRO_ANTECEDENTE',
} as const satisfies Record<TipoDeDocumento, string>;

/** Tipo de documento que se propone para un respaldo general de la rendición. */
const TIPO_DOCUMENTAL_DE_LA_RENDICION = 'OTRO_ANTECEDENTE';

export const LISTADO_DE_RESPALDOS = {
  ordenes: ['subido', 'nombre'],
  ordenPorDefecto: 'subido',
  direccionPorDefecto: 'asc',
} as const satisfies ConfiguracionDeListado<string, never>;

export type OrdenDeRespaldos = (typeof LISTADO_DE_RESPALDOS.ordenes)[number];
export type ParametrosDeRespaldos = ParametrosDeListado<OrdenDeRespaldos, never>;

/** Un respaldo de la lista, con lo que muestran su fila y su vista previa. */
export type RespaldoListado = {
  id: string;
  nombre: string;
  tipoDocumental: string;
  /** «JPEG», «PNG», «WebP» o «PDF»: el tipo que comprobó la plataforma. */
  formato: string;
  /** Cómo se muestra en la página: una imagen o un PDF. */
  vista: 'IMAGEN' | 'PDF';
  /** Tamaño y huella SHA-256 del archivo guardado (RN-100), para la vista previa común (T8.1). */
  tamanoBytes: number;
  sha256: string;
  /** «Cámara del teléfono» o «Archivo del equipo». */
  origen: string;
  subidoPor: string;
  subidoEn: Date;
  /** De qué es respaldo: null si es general de la rendición. */
  gasto: { id: string; descripcion: string; monto: number; fechaUtilizacion: Date } | null;
  puedeDescargar: boolean;
  /** «Vigente» o «Anulado» (T8.2): un respaldo anulado sigue en la lista y no se cuenta. */
  estado: { etiqueta: string; tono: TonoDeEstado };
};

/** Lo que necesita el formulario para cargar respaldos, si el usuario puede cargarlos. */
export type CargaDeRespaldos = {
  vinculo: Extract<VinculoDeCarga, 'RENDICION' | 'GASTO'>;
  vinculoId: string;
  /** Valores activos de «Tipos de documento», sin «Archivo de carga», que es de los lotes. */
  tipos: { valor: string; etiqueta: string }[];
  /** El tipo que se propone, o null si no está activo. */
  tipoPorOmision: string | null;
  /** `documento.tamano_max_mb`: el navegador lo revisa antes de enviar. */
  tamanoMaximoMb: number;
  /** Dirección completa de esta misma pantalla, para abrirla en el teléfono con el código QR. */
  direccionEnElTelefono: string;
};

/** La rendición de la que se muestran los respaldos, para su encabezado y su alcance. */
type RendicionDeLosRespaldos = {
  id: string;
  folio: string;
  estado: EtiquetaDeEstado;
  borrador: boolean;
};

type RendicionLeida = {
  id: string;
  folio: string;
  estado: string;
  responsableId: string;
  unidad: { ruta: string };
};

/** La rendición, si el usuario la ve con `rendiciones.ver`; si no, null. */
async function rendicionVisible(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<RendicionLeida | null> {
  exigirPermiso(usuario, PERMISO_PARA_VER_LA_RENDICION);
  if (!esIdentificador(id)) return null;
  return db.rendicion.findFirst({
    where: { id, unidad: unidadesEnAlcance(usuario, PERMISO_PARA_VER_LA_RENDICION) },
    select: {
      id: true,
      folio: true,
      estado: true,
      responsableId: true,
      unidad: { select: { ruta: true } },
    },
  });
}

/**
 * Si el usuario carga respaldos en la rendición: es quien rinde, la rendición está en borrador y
 * tiene `documentos.cargar` sobre su unidad (supuestos de T4.3).
 */
function cargaRespaldos(usuario: ContextoDeUsuario, rendicion: RendicionLeida): boolean {
  return (
    rendicion.estado === 'BORRADOR' &&
    rendicion.responsableId === usuario.id &&
    estaEnAlcance(usuario, PERMISO_PARA_CARGAR, rendicion.unidad.ruta)
  );
}

/** Lo que necesita el formulario de carga: los tipos, el propuesto, el máximo y la dirección. */
async function datosDeLaCarga(
  usuario: ContextoDeUsuario,
  vinculo: CargaDeRespaldos['vinculo'],
  vinculoId: string,
  tipoPropuesto: string,
  direccion: string,
): Promise<CargaDeRespaldos> {
  exigirPermiso(usuario, PERMISO_PARA_CARGAR);
  const [tipos, parametros] = await Promise.all([
    db.itemCatalogo.findMany({
      where: {
        catalogo: { clave: 'TIPO_DOCUMENTAL' },
        activo: true,
        codigo: { not: 'ARCHIVO_DE_CARGA' },
      },
      orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
      select: { id: true, nombre: true, codigo: true },
    }),
    leerParametros(['documento.tamano_max_mb']),
  ]);
  return {
    vinculo,
    vinculoId,
    tipos: tipos.map((tipo) => ({ valor: tipo.id, etiqueta: tipo.nombre })),
    tipoPorOmision: tipos.find((tipo) => tipo.codigo === tipoPropuesto)?.id ?? null,
    tamanoMaximoMb: parametros['documento.tamano_max_mb'],
    direccionEnElTelefono: new URL(direccion, entorno().APP_URL).toString(),
  };
}

function ordenDeRespaldos(
  orden: OrdenDeRespaldos,
  direccion: 'asc' | 'desc',
): Prisma.DocumentoOrderByWithRelationInput[] {
  if (orden === 'nombre') return [{ nombreOriginal: direccion }, { subidoEn: 'asc' }];
  return [{ subidoEn: direccion }, { id: direccion }];
}

/**
 * Una página de respaldos vigentes de la rendición que cumplen `donde`, si el usuario tiene
 * `documentos.ver` sobre su unidad; si no, null.
 */
async function paginaDeRespaldos(
  usuario: ContextoDeUsuario,
  rendicion: RendicionLeida,
  donde: Prisma.DocumentoWhereInput,
  parametros: ParametrosDeRespaldos,
): Promise<{ filas: RespaldoListado[]; total: number } | null> {
  if (!estaEnAlcance(usuario, PERMISO_PARA_VER, rendicion.unidad.ruta)) return null;
  const where: Prisma.DocumentoWhereInput = {
    ...donde,
    rendicionId: rendicion.id,
    esVersionVigente: true,
    ...(parametros.busqueda && {
      nombreOriginal: { contains: parametros.busqueda, mode: 'insensitive' },
    }),
  };
  const [total, documentos] = await Promise.all([
    db.documento.count({ where }),
    db.documento.findMany({
      where,
      orderBy: ordenDeRespaldos(parametros.orden, parametros.direccion),
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: {
        id: true,
        nombreOriginal: true,
        mime: true,
        tamanoBytes: true,
        sha256: true,
        origen: true,
        subidoEn: true,
        estado: true,
        tipoDocumental: { select: { nombre: true } },
        subidoPor: { select: { name: true } },
        gasto: {
          select: { id: true, descripcion: true, monto: true, fechaUtilizacion: true },
        },
      },
    }),
  ]);
  const puedeDescargar = estaEnAlcance(usuario, PERMISO_PARA_DESCARGAR, rendicion.unidad.ruta);
  return {
    total,
    filas: documentos.map((documento) => {
      const tipo = esTipoDeArchivo(documento.mime) ? TIPOS_DE_ARCHIVO[documento.mime] : null;
      return {
        id: documento.id,
        nombre: documento.nombreOriginal,
        tipoDocumental: documento.tipoDocumental.nombre,
        formato: tipo?.nombre ?? 'Otro',
        vista: tipo?.imagen ? 'IMAGEN' : 'PDF',
        tamanoBytes: documento.tamanoBytes,
        sha256: documento.sha256,
        origen:
          documento.origen === 'CAMARA' || documento.origen === 'CARGA'
            ? NOMBRES_DEL_ORIGEN_DE_CARGA[documento.origen]
            : 'Generado por la plataforma',
        subidoPor: documento.subidoPor?.name ?? 'Plataforma',
        subidoEn: documento.subidoEn,
        gasto: documento.gasto,
        puedeDescargar,
        estado: ESTADOS_DE_DOCUMENTO[documento.estado],
      };
    }),
  };
}

/** La rendición para el encabezado, con su estado en palabras. */
async function rendicionDelEncabezado(
  usuario: ContextoDeUsuario,
  rendicion: RendicionLeida,
): Promise<RendicionDeLosRespaldos> {
  const etiquetas = await etiquetasDeEstados(usuario, PERMISO_PARA_VER_LA_RENDICION, 'RENDICION');
  return {
    id: rendicion.id,
    folio: rendicion.folio,
    estado: etiquetaDe(etiquetas, rendicion.estado),
    borrador: rendicion.estado === 'BORRADOR',
  };
}

// Respaldos de un gasto (`/rendiciones/[id]/gastos/[gastoId]`)

export type RespaldosDelGasto = {
  rendicion: RendicionDeLosRespaldos;
  gasto: {
    id: string;
    fechaUtilizacion: Date;
    descripcion: string;
    categoria: string;
    monto: number;
    tipoDocumento: TipoDeDocumento;
    numeroDocumento: string | null;
    estado: EtiquetaDeEstado;
  };
  /** Los respaldos del gasto, o null si el usuario no tiene `documentos.ver` sobre la rendición. */
  respaldos: { filas: RespaldoListado[]; total: number } | null;
  /** El formulario de carga, si el usuario carga respaldos en este gasto; si no, null. */
  carga: CargaDeRespaldos | null;
};

/**
 * Un gasto de una rendición que el usuario ve, con una página de sus respaldos, o null si no existe,
 * no es de esa rendición o la rendición está fuera de su alcance. Es la pantalla que abre el código
 * QR de «Continuar en el teléfono» (O.5).
 */
export async function obtenerRespaldosDelGasto(
  usuario: ContextoDeUsuario,
  rendicionId: string,
  gastoId: string,
  parametros: ParametrosDeRespaldos,
): Promise<RespaldosDelGasto | null> {
  const rendicion = await rendicionVisible(usuario, rendicionId);
  if (!rendicion || !esIdentificador(gastoId)) return null;
  const gasto = await db.gasto.findFirst({
    where: { id: gastoId, rendicionId: rendicion.id },
    select: {
      id: true,
      fechaUtilizacion: true,
      descripcion: true,
      monto: true,
      tipoDocumento: true,
      numeroDocumento: true,
      estado: true,
      categoria: { select: { nombre: true } },
    },
  });
  if (!gasto) return null;

  const [encabezado, etiquetasDeGasto, respaldos] = await Promise.all([
    rendicionDelEncabezado(usuario, rendicion),
    etiquetasDeEstados(usuario, PERMISO_PARA_VER_LA_RENDICION, 'GASTO'),
    paginaDeRespaldos(usuario, rendicion, { gastoId: gasto.id }, parametros),
  ]);
  const carga =
    cargaRespaldos(usuario, rendicion) && gasto.estado === 'REGISTRADO'
      ? await datosDeLaCarga(
          usuario,
          'GASTO',
          gasto.id,
          TIPO_DOCUMENTAL_DEL_GASTO[gasto.tipoDocumento],
          `/rendiciones/${rendicion.id}/gastos/${gasto.id}`,
        )
      : null;

  return {
    rendicion: encabezado,
    gasto: {
      id: gasto.id,
      fechaUtilizacion: gasto.fechaUtilizacion,
      descripcion: gasto.descripcion,
      categoria: gasto.categoria.nombre,
      monto: gasto.monto,
      tipoDocumento: gasto.tipoDocumento,
      numeroDocumento: gasto.numeroDocumento,
      estado: etiquetaDe(etiquetasDeGasto, gasto.estado),
    },
    respaldos,
    carga,
  };
}

// Documentos de la rendición (`/rendiciones/[id]/documentos`)

export type DocumentosDeLaRendicion = {
  rendicion: RendicionDeLosRespaldos;
  /** Todos sus respaldos, generales y de sus gastos (E.6), o null sin `documentos.ver`. */
  respaldos: { filas: RespaldoListado[]; total: number } | null;
  /** El formulario de los respaldos generales, si el usuario los carga; si no, null. */
  carga: CargaDeRespaldos | null;
};

/**
 * Los respaldos de una rendición que el usuario ve, los generales y los de sus gastos (E.6), con el
 * formulario de los respaldos generales para quien rinde, o null si no la ve.
 */
export async function obtenerDocumentosDeLaRendicion(
  usuario: ContextoDeUsuario,
  rendicionId: string,
  parametros: ParametrosDeRespaldos,
): Promise<DocumentosDeLaRendicion | null> {
  const rendicion = await rendicionVisible(usuario, rendicionId);
  if (!rendicion) return null;
  const [encabezado, respaldos] = await Promise.all([
    rendicionDelEncabezado(usuario, rendicion),
    paginaDeRespaldos(usuario, rendicion, {}, parametros),
  ]);
  const carga = cargaRespaldos(usuario, rendicion)
    ? await datosDeLaCarga(
        usuario,
        'RENDICION',
        rendicion.id,
        TIPO_DOCUMENTAL_DE_LA_RENDICION,
        `/rendiciones/${rendicion.id}/documentos`,
      )
    : null;
  return { rendicion: encabezado, respaldos, carga };
}

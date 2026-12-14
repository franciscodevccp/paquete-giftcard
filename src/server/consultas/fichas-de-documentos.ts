import { z } from 'zod';

import type { Prisma } from '@/generated/prisma/client';
import { claseDelDocumento } from '@/lib/documentos';
import type { TonoDeEstado } from '@/lib/estados';
import { ESTADOS_DE_DOCUMENTO } from '@/lib/repositorio-de-documentos';
import { db } from '@/server/db';
import { leerParametros } from '@/server/parametros';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { estaEnAlcance, exigirPermiso } from '@/server/permisos/verificar';

import {
  SELECCION_DE_DOCUMENTO,
  aFilasDeDocumento,
  type FilaDeDocumento,
} from './repositorio-de-documentos';
import { documentosVisibles } from './visibilidad-de-documentos';

/**
 * Ficha de un documento (T8.2: I.7, I.8, RN-101, RN-104; docs/06-modulos-y-pantallas.md, sección 9):
 * la ve quien ve el documento con `documentos.ver` y el alcance de su registro (RN-103). Trae lo que
 * muestra el repositorio, su versión y su anulación, todas sus versiones y lo que el usuario puede
 * hacer con ella. Sus consultas y su historial se leen de la bitácora (`auditoria.ts`).
 */

const PERMISO_PARA_VER: ClaveDePermiso = 'documentos.ver';

const RUTA = { select: { ruta: true } } as const;

const SELECCION_DE_LA_FICHA = {
  ...SELECCION_DE_DOCUMENTO,
  raizId: true,
  numeroVersion: true,
  esVersionVigente: true,
  motivoVersion: true,
  motivoAnulacion: true,
  anuladoEn: true,
  anuladoPor: { select: { name: true } },
  plantilla: true,
  loteCargaId: true,
  ticketId: true,
  tarjetaId: true,
  rendicionId: true,
  tarjeta: { select: { id: true, identificador: true, unidadCustodia: RUTA } },
  rendicion: {
    select: { id: true, folio: true, unidad: RUTA, estado: true, responsableId: true },
  },
  gasto: { select: { id: true, monto: true, estado: true } },
} as const satisfies Prisma.DocumentoSelect;

type DocumentoDeLaFicha = Prisma.DocumentoGetPayload<{ select: typeof SELECCION_DE_LA_FICHA }>;

export type VersionDelDocumento = {
  id: string;
  numero: number;
  nombre: string;
  estado: { etiqueta: string; tono: TonoDeEstado };
  subidoEn: Date;
  subidoPor: string;
  /** Motivo de la versión nueva; null en la versión 1. */
  motivo: string | null;
  /** Si es la versión vigente del documento: la última, «Vigente» o «Anulado». */
  esLaVigente: boolean;
  /** Si es la versión que muestra la ficha. */
  esEsta: boolean;
};

/** Lo que el usuario puede hacer con la versión de la ficha (RN-101). */
export type CambiosDelDocumento = {
  nuevaVersion: boolean;
  /** «Anular» con la acción de un documento de una tarjeta o con la de un respaldo; null si no. */
  anular: 'DOCUMENTO' | 'RESPALDO' | null;
};

export type FichaDeDocumento = FilaDeDocumento & {
  numeroVersion: number;
  /** Si es la versión vigente; una reemplazada muestra el enlace a la vigente. */
  esVersionVigente: boolean;
  /** Motivo de la versión nueva; null en la versión 1. */
  motivoVersion: string | null;
  anulacion: { motivo: string; en: Date; por: string } | null;
  /** Todas las versiones del documento, de la más nueva a la más antigua. */
  versiones: VersionDelDocumento[];
  cambios: CambiosDelDocumento;
  /** `documento.tamano_max_mb`: el navegador revisa el archivo de una versión nueva antes de enviarlo. */
  tamanoMaximoMb: number;
};

const SIN_CAMBIOS: CambiosDelDocumento = { nuevaVersion: false, anular: null };

/**
 * Los cambios que el servidor aceptaría (`documentos-cargados.ts`), para mostrar solo los botones que
 * el usuario puede usar: la versión vigente y no anulada; la de una tarjeta, con `documentos.cargar`
 * o `documentos.anular` sobre la unidad que la custodia; un respaldo, solo de quien rinde, en
 * borrador y con su gasto registrado, con `documentos.cargar` sobre la unidad de la rendición.
 */
function cambiosPosibles(
  usuario: ContextoDeUsuario,
  documento: DocumentoDeLaFicha,
): CambiosDelDocumento {
  if (documento.estado !== 'VIGENTE') return SIN_CAMBIOS;
  const clase = claseDelDocumento(documento);
  const { tarjeta, rendicion, gasto } = documento;
  if (clase === 'TARJETA' && tarjeta) {
    const ruta = tarjeta.unidadCustodia.ruta;
    return {
      nuevaVersion: estaEnAlcance(usuario, 'documentos.cargar', ruta),
      anular: estaEnAlcance(usuario, 'documentos.anular', ruta) ? 'DOCUMENTO' : null,
    };
  }
  if (clase === 'RESPALDO' && rendicion) {
    const puede =
      rendicion.estado === 'BORRADOR' &&
      rendicion.responsableId === usuario.id &&
      estaEnAlcance(usuario, 'documentos.cargar', rendicion.unidad.ruta) &&
      (!gasto || gasto.estado === 'REGISTRADO');
    return { nuevaVersion: puede, anular: puede ? 'RESPALDO' : null };
  }
  return SIN_CAMBIOS;
}

/** La ficha de un documento que el usuario ve, o null si no existe o está fuera de su alcance. */
export async function fichaDeDocumento(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<FichaDeDocumento | null> {
  exigirPermiso(usuario, PERMISO_PARA_VER);
  if (!z.uuid().safeParse(id).success) return null;
  const visibles = documentosVisibles(usuario, PERMISO_PARA_VER);
  const documento = await db.documento.findFirst({
    where: { AND: [{ id }, visibles] },
    select: SELECCION_DE_LA_FICHA,
  });
  if (!documento) return null;

  const [[fila], versiones, parametros] = await Promise.all([
    aFilasDeDocumento(usuario, [documento]),
    db.documento.findMany({
      where: { AND: [{ raizId: documento.raizId }, visibles] },
      orderBy: { numeroVersion: 'desc' },
      select: {
        id: true,
        numeroVersion: true,
        nombreOriginal: true,
        estado: true,
        subidoEn: true,
        subidoPor: { select: { name: true } },
        motivoVersion: true,
        esVersionVigente: true,
      },
    }),
    leerParametros(['documento.tamano_max_mb']),
  ]);
  if (!fila) return null;

  const { motivoAnulacion, anuladoEn, anuladoPor } = documento;
  return {
    ...fila,
    numeroVersion: documento.numeroVersion,
    esVersionVigente: documento.esVersionVigente,
    motivoVersion: documento.motivoVersion,
    anulacion:
      motivoAnulacion && anuladoEn
        ? { motivo: motivoAnulacion, en: anuladoEn, por: anuladoPor?.name ?? 'Plataforma' }
        : null,
    versiones: versiones.map((version) => ({
      id: version.id,
      numero: version.numeroVersion,
      nombre: version.nombreOriginal,
      estado: ESTADOS_DE_DOCUMENTO[version.estado],
      subidoEn: version.subidoEn,
      subidoPor: version.subidoPor?.name ?? 'Plataforma',
      motivo: version.motivoVersion,
      esLaVigente: version.esVersionVigente,
      esEsta: version.id === documento.id,
    })),
    cambios: cambiosPosibles(usuario, documento),
    tamanoMaximoMb: parametros['documento.tamano_max_mb'],
  };
}

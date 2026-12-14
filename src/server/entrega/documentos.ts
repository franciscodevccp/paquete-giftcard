import { createHash } from 'node:crypto';

import type { Prisma } from '@/generated/prisma/client';
import { PLANTILLAS_DE_DOCUMENTO, type PlantillaDeDocumento } from '@/lib/documentos';
import type { ClienteDeTransaccion } from '@/server/acciones/cliente';
import { almacen } from '@/server/almacenamiento';

import { nombreSeguro, type Paquete } from './archivos';
import { fechaHoraDeChile, lineaCsv, lineaCsvNeutralizada } from './csv';

/**
 * Los documentos en la entrega de información (K.25): cada archivo del almacén, en la carpeta del
 * registro al que pertenece, y un índice que vincula cada archivo con su registro. Antes de copiarlo,
 * el archivo se compara con su huella: uno que falta o que no coincide queda marcado en el índice y
 * en los problemas de la entrega.
 */

type CampoDeVinculo =
  | 'tarjetaId'
  | 'asignacionId'
  | 'traspasoId'
  | 'loteCargaId'
  | 'rendicionId'
  | 'gastoId'
  | 'ticketId';

type VinculoDelDocumento = {
  campo: CampoDeVinculo;
  /**
   * La carpeta de sus documentos, o nula si el vínculo nunca la elige: el respaldo de un gasto va en
   * la carpeta de su rendición, que la base exige junto con el gasto (`documento_gasto_con_su_rendicion`).
   */
  carpeta: string | null;
  titulo: string;
  /** El identificador visible de cada registro: el de la tarjeta o el folio. */
  leer: (tx: ClienteDeTransaccion, ids: string[]) => Promise<[string, string][]>;
};

/**
 * Los campos de `Documento` que lo vinculan a un registro, en el orden en que eligen su carpeta: la del
 * primer vínculo que tiene el documento. Un campo nuevo que apunte a otro modelo se suma aquí o a
 * `REFERENCIAS_QUE_NO_SON_VINCULO`: lo exige tests/integracion/entrega-de-informacion.test.ts.
 */
export const VINCULOS_DEL_DOCUMENTO: readonly VinculoDelDocumento[] = [
  {
    campo: 'tarjetaId',
    carpeta: 'tarjetas',
    titulo: 'Tarjeta',
    leer: async (tx, ids) =>
      (
        await tx.tarjeta.findMany({
          where: { id: { in: ids } },
          select: { id: true, identificador: true },
        })
      ).map((tarjeta) => [tarjeta.id, tarjeta.identificador]),
  },
  {
    campo: 'asignacionId',
    carpeta: 'asignaciones',
    titulo: 'Asignación',
    leer: async (tx, ids) =>
      (
        await tx.asignacion.findMany({
          where: { id: { in: ids } },
          select: { id: true, folio: true },
        })
      ).map((asignacion) => [asignacion.id, asignacion.folio]),
  },
  {
    campo: 'traspasoId',
    carpeta: 'traspasos',
    titulo: 'Traspaso de custodia',
    leer: async (tx, ids) =>
      (
        await tx.traspaso.findMany({
          where: { id: { in: ids } },
          select: { id: true, folio: true },
        })
      ).map((traspaso) => [traspaso.id, traspaso.folio]),
  },
  // Un lote de carga no tiene folio: su carpeta lleva su identificador interno.
  {
    campo: 'loteCargaId',
    carpeta: 'lotes-de-carga',
    titulo: 'Lote de carga',
    leer: (_tx, ids) => Promise.resolve(ids.map((id) => [id, id])),
  },
  // Los respaldos de una rendición (T4.3) van en la carpeta de la rendición, también los de sus gastos.
  {
    campo: 'rendicionId',
    carpeta: 'rendiciones',
    titulo: 'Rendición',
    leer: async (tx, ids) =>
      (
        await tx.rendicion.findMany({
          where: { id: { in: ids } },
          select: { id: true, folio: true },
        })
      ).map((rendicion) => [rendicion.id, rendicion.folio]),
  },
  // Un gasto no tiene folio: el índice lleva su identificador, el de la tabla de gastos.
  {
    campo: 'gastoId',
    carpeta: null,
    titulo: 'Gasto',
    leer: (_tx, ids) => Promise.resolve(ids.map((id) => [id, id])),
  },
  // Los adjuntos de un ticket de soporte (K.4).
  {
    campo: 'ticketId',
    carpeta: 'tickets',
    titulo: 'Ticket',
    leer: async (tx, ids) =>
      (
        await tx.ticket.findMany({
          where: { id: { in: ids } },
          select: { id: true, folio: true },
        })
      ).map((ticket) => [ticket.id, ticket.folio]),
  },
];

/** Los campos de `Documento` que apuntan a otro modelo sin ser el registro al que pertenece. */
export const REFERENCIAS_QUE_NO_SON_VINCULO = [
  'tipoDocumentalId',
  'raizId',
  'unidadId',
  'subidoPorId',
  // Quién anuló el documento (T8.2).
  'anuladoPorId',
] as const;

const ESTADOS: Readonly<Record<string, string>> = {
  VIGENTE: 'Vigente',
  REEMPLAZADO: 'Reemplazado',
  ANULADO: 'Anulado',
};

const ORIGENES: Readonly<Record<string, string>> = {
  CARGA: 'Cargado',
  CAMARA: 'Cámara del teléfono',
  GENERADO: 'Generado por la plataforma',
  FIRMADO: 'Firmado',
};

const COLUMNAS_DEL_DOCUMENTO = {
  id: true,
  nombreOriginal: true,
  tamanoBytes: true,
  sha256: true,
  claveAlmacen: true,
  numeroVersion: true,
  esVersionVigente: true,
  estado: true,
  origen: true,
  plantilla: true,
  codigoVerificacion: true,
  subidoEn: true,
  tipoDocumentalId: true,
  unidadId: true,
  subidoPorId: true,
  tarjetaId: true,
  asignacionId: true,
  traspasoId: true,
  loteCargaId: true,
  rendicionId: true,
  gastoId: true,
  ticketId: true,
} as const satisfies Prisma.DocumentoSelect;

type FilaDeDocumento = Prisma.DocumentoGetPayload<{ select: typeof COLUMNAS_DEL_DOCUMENTO }>;

/** Lo que la transacción de la entrega lee de cada documento; los archivos se copian después. */
export type DocumentoPorEntregar = {
  id: string;
  nombreOriginal: string;
  tamanoBytes: number;
  sha256: string;
  claveAlmacen: string;
  version: number;
  vigente: boolean;
  estado: string;
  origen: string;
  plantilla: string | null;
  codigoVerificacion: string | null;
  subidoEn: Date;
  tipo: string | null;
  unidad: string | null;
  subidoPor: string | null;
  /** El identificador del registro de cada vínculo, en el orden de `VINCULOS_DEL_DOCUMENTO`. */
  vinculos: (string | null)[];
};

const DOCUMENTOS_POR_LECTURA = 1_000;
const IDS_POR_CONSULTA = 5_000;

/**
 * Lee de a partes y una tras otra (docs/07, trampas de Prisma 7) el texto de cada id: el nombre, el
 * folio o el identificador del registro.
 */
async function textosDe(
  ids: readonly (string | null)[],
  leer: (parte: string[]) => Promise<[string, string][]>,
): Promise<Map<string, string>> {
  const unicos = [...new Set(ids.filter((id): id is string => id !== null))];
  const textos = new Map<string, string>();
  for (let inicio = 0; inicio < unicos.length; inicio += IDS_POR_CONSULTA) {
    for (const [id, texto] of await leer(unicos.slice(inicio, inicio + IDS_POR_CONSULTA))) {
      textos.set(id, texto);
    }
  }
  return textos;
}

/** Lee los datos de todos los documentos, en el orden en que se cargaron. */
export async function leerDocumentos(tx: ClienteDeTransaccion): Promise<DocumentoPorEntregar[]> {
  const filas: FilaDeDocumento[] = [];
  let ultimo: string | null = null;
  for (;;) {
    const lote: FilaDeDocumento[] = await tx.documento.findMany({
      select: COLUMNAS_DEL_DOCUMENTO,
      orderBy: [{ subidoEn: 'asc' }, { id: 'asc' }],
      take: DOCUMENTOS_POR_LECTURA,
      ...(ultimo === null ? {} : { cursor: { id: ultimo }, skip: 1 }),
    });
    filas.push(...lote);
    const final = lote.at(-1);
    if (!final || lote.length < DOCUMENTOS_POR_LECTURA) break;
    ultimo = final.id;
  }

  const tipos = await textosDe(
    filas.map((fila) => fila.tipoDocumentalId),
    async (ids) =>
      (
        await tx.itemCatalogo.findMany({
          where: { id: { in: ids } },
          select: { id: true, nombre: true },
        })
      ).map((tipo) => [tipo.id, tipo.nombre]),
  );
  const unidades = await textosDe(
    filas.map((fila) => fila.unidadId),
    async (ids) =>
      (
        await tx.unidadOrganizacional.findMany({
          where: { id: { in: ids } },
          select: { id: true, nombre: true },
        })
      ).map((unidad) => [unidad.id, unidad.nombre]),
  );
  const personas = await textosDe(
    filas.map((fila) => fila.subidoPorId),
    async (ids) =>
      (
        await tx.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
      ).map((persona) => [persona.id, persona.name]),
  );
  const registros: Map<string, string>[] = [];
  for (const vinculo of VINCULOS_DEL_DOCUMENTO) {
    registros.push(
      await textosDe(
        filas.map((fila) => fila[vinculo.campo]),
        (ids) => vinculo.leer(tx, ids),
      ),
    );
  }

  return filas.map((fila) => ({
    id: fila.id,
    nombreOriginal: fila.nombreOriginal,
    tamanoBytes: fila.tamanoBytes,
    sha256: fila.sha256,
    claveAlmacen: fila.claveAlmacen,
    version: fila.numeroVersion,
    vigente: fila.esVersionVigente,
    estado: fila.estado,
    origen: fila.origen,
    plantilla: fila.plantilla,
    codigoVerificacion: fila.codigoVerificacion,
    subidoEn: fila.subidoEn,
    tipo: tipos.get(fila.tipoDocumentalId) ?? null,
    unidad: unidades.get(fila.unidadId) ?? null,
    subidoPor: fila.subidoPorId === null ? null : (personas.get(fila.subidoPorId) ?? null),
    vinculos: VINCULOS_DEL_DOCUMENTO.map((vinculo, indice) => {
      const id = fila[vinculo.campo];
      return id === null ? null : (registros[indice]?.get(id) ?? id);
    }),
  }));
}

/** La carpeta de un documento: la del primero de sus vínculos que elige carpeta. */
export function carpetaDelDocumento(documento: Pick<DocumentoPorEntregar, 'vinculos'>): string {
  const indice = documento.vinculos.findIndex(
    (registro, i) => registro !== null && Boolean(VINCULOS_DEL_DOCUMENTO[i]?.carpeta),
  );
  const carpeta = VINCULOS_DEL_DOCUMENTO[indice]?.carpeta;
  const registro = documento.vinculos[indice];
  if (!carpeta || !registro) return 'documentos/sin-vinculo';
  return `documentos/${carpeta}/${nombreSeguro(registro, 'registro')}`;
}

export type ResumenDeDocumentos = {
  documentos: number;
  bytes: number;
  /** Documentos cuyo archivo falta en el almacén o no coincide con su huella. */
  problemas: string[];
};

export const RUTA_DEL_INDICE_DE_DOCUMENTOS = 'documentos/indice.csv';

export const COMPROBACIONES = {
  correcta: 'Sí',
  distinta: 'No coincide con su huella',
  falta: 'Falta en el almacén',
} as const;

/**
 * Copia cada documento al paquete y escribe su índice. Dentro de su carpeta, el archivo se numera en
 * el orden en que se cargó: dos archivos con el mismo nombre no chocan.
 */
export async function entregarDocumentos(
  documentos: readonly DocumentoPorEntregar[],
  paquete: Paquete,
): Promise<ResumenDeDocumentos> {
  const indice = await paquete.abrir(RUTA_DEL_INDICE_DE_DOCUMENTOS);
  await indice.escribir(
    lineaCsv([
      'Archivo',
      'Documento',
      'Nombre original',
      'Tipo de documento',
      ...VINCULOS_DEL_DOCUMENTO.map((vinculo) => vinculo.titulo),
      'Versión',
      'Versión vigente',
      'Estado',
      'Origen',
      'Plantilla',
      'Código de verificación',
      'Unidad',
      'Subido por',
      'Fecha de carga',
      'Tamaño en bytes',
      'SHA-256',
      'Huella comprobada',
    ]),
  );

  const porCarpeta = new Map<string, number>();
  const problemas: string[] = [];
  let bytes = 0;
  for (const documento of documentos) {
    const carpeta = carpetaDelDocumento(documento);
    const numero = (porCarpeta.get(carpeta) ?? 0) + 1;
    porCarpeta.set(carpeta, numero);
    const ruta = `${carpeta}/${String(numero).padStart(2, '0')}-${nombreSeguro(documento.nombreOriginal)}`;

    let contenido: Uint8Array | null;
    try {
      contenido = await almacen().leer(documento.claveAlmacen);
    } catch {
      contenido = null;
    }
    let comprobacion: string = COMPROBACIONES.falta;
    if (contenido !== null) {
      // Un error al escribir en el paquete no es del documento: detiene la entrega.
      await paquete.escribir(ruta, contenido);
      bytes += contenido.length;
      const huella = createHash('sha256').update(contenido).digest('hex');
      comprobacion =
        huella === documento.sha256 ? COMPROBACIONES.correcta : COMPROBACIONES.distinta;
    }
    if (comprobacion !== COMPROBACIONES.correcta) {
      problemas.push(
        `El documento ${documento.id} («${documento.nombreOriginal}»): ${comprobacion.toLowerCase()}.`,
      );
    }

    const plantilla = documento.plantilla as PlantillaDeDocumento | null;
    await indice.escribir(
      lineaCsvNeutralizada([
        contenido === null ? null : ruta.slice('documentos/'.length),
        documento.id,
        documento.nombreOriginal,
        documento.tipo,
        ...documento.vinculos,
        String(documento.version),
        documento.vigente ? 'Sí' : 'No',
        ESTADOS[documento.estado] ?? documento.estado,
        ORIGENES[documento.origen] ?? documento.origen,
        plantilla ? PLANTILLAS_DE_DOCUMENTO[plantilla].titulo : null,
        documento.codigoVerificacion,
        documento.unidad,
        documento.subidoPor ?? 'Plataforma',
        fechaHoraDeChile(documento.subidoEn),
        String(documento.tamanoBytes),
        documento.sha256,
        comprobacion,
      ]),
    );
  }
  await indice.cerrar();
  return { documentos: documentos.length, bytes, problemas };
}

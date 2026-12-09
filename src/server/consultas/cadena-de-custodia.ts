import { z } from 'zod';

import type { Prisma, TipoMovimientoTarjeta } from '@/generated/prisma/client';
import {
  type Custodio,
  type ExtremosDelEslabon,
  type VacioDeLaCadena,
  vaciosDeLaCadena,
} from '@/lib/cadena-de-custodia';
import { etiquetaDeOrigen, etiquetaDeProveedor } from '@/lib/catalogos-de-adquisicion';
import { PLANTILLAS_DE_DOCUMENTO, type PlantillaDeDocumento } from '@/lib/documentos';
import { formatearFechaCalendario, formatearFechaHora } from '@/lib/formato';
import { db } from '@/server/db';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { estaEnAlcance } from '@/server/permisos/verificar';

import type { ParametrosDeMovimientos } from './tarjetas';
import { tarjetasVisibles } from './visibilidad-de-tarjetas';

/**
 * Cadena de custodia de una tarjeta (D.6, RN-34): cada paso de la tarjeta de una unidad o de una
 * persona a otra, del registro a la custodia actual, con su comprobante. Sale de los movimientos de
 * la tarjeta, que son solo de inserción:
 *
 * - «Registro»: del proveedor a la unidad que la recibe, con el origen de la adquisición.
 * - «Traspaso de custodia»: de una unidad a otra, con quién entrega y quién recibe (RN-26) y el
 *   comprobante de traspaso.
 * - «Asignación»: de la unidad de origen a la del centro de responsabilidad (RN-27), con el
 *   comprobante de asignación.
 * - «Entrega»: de la unidad a la persona responsable (RN-30), con el acta de entrega y la recepción
 *   como evidencia (RN-31).
 * - «Anulación de la asignación»: de vuelta a la unidad de origen (RN-33), desde la persona si ya se
 *   había entregado.
 * - «Anulación de la tarjeta»: la persona que la tenía a su cargo deja de tenerla (T3.5).
 *
 * La ve quien ve la tarjeta: `tarjetas.ver` sobre la unidad que la custodia o sobre una que la
 * custodió antes. Las fases siguientes suman sus eslabones (reemisión, cierre).
 */

const PERMISO_PARA_VER: ClaveDePermiso = 'tarjetas.ver';
const PERMISO_PARA_VER_EL_REGISTRO: ClaveDePermiso = 'asignaciones.ver';
const PERMISO_PARA_DESCARGAR: ClaveDePermiso = 'documentos.descargar';

/** Movimientos que mueven la custodia. La recepción es evidencia de la entrega, no un eslabón. */
const TIPOS_DE_LA_CADENA = [
  'REGISTRO',
  'TRASPASO_CUSTODIA',
  'ASIGNACION',
  'ENTREGA',
  'ANULACION_ASIGNACION',
] as const satisfies readonly TipoMovimientoTarjeta[];

const TITULOS: Partial<Record<TipoMovimientoTarjeta, string>> = {
  REGISTRO: 'Registro',
  TRASPASO_CUSTODIA: 'Traspaso de custodia',
  ASIGNACION: 'Asignación',
  ENTREGA: 'Entrega',
  ANULACION_ASIGNACION: 'Anulación de la asignación',
  CAMBIO_ESTADO: 'Anulación de la tarjeta',
};

/** El documento en PDF de cada eslabón que lo tiene (O.4). */
const PLANTILLA_DEL_ESLABON: Partial<Record<TipoMovimientoTarjeta, PlantillaDeDocumento>> = {
  TRASPASO_CUSTODIA: 'COMPROBANTE_TRASPASO',
  ASIGNACION: 'COMPROBANTE_ASIGNACION',
  ENTREGA: 'ACTA_ENTREGA',
};

const UNIDAD = { select: { id: true, codigo: true, nombre: true } } as const;
const PERSONA = { select: { id: true, name: true } } as const;

const COLUMNAS_DEL_ESLABON = {
  id: true,
  tipo: true,
  fecha: true,
  detalle: true,
  referenciaTipo: true,
  referenciaId: true,
  unidadOrigen: UNIDAD,
  unidadDestino: UNIDAD,
  responsableOrigen: PERSONA,
  responsableDestino: PERSONA,
  motivo: { select: { nombre: true } },
  usuario: { select: { name: true } },
} satisfies Prisma.MovimientoTarjetaSelect;

type MovimientoDeLaCadena = Prisma.MovimientoTarjetaGetPayload<{
  select: typeof COLUMNAS_DEL_ESLABON;
}>;

type UnidadLeida = { id: string; codigo: string; nombre: string } | null;

/** Un extremo del eslabón, como se muestra: el proveedor o una unidad, con la persona a cargo. */
export type ExtremoDelEslabon =
  | { tipo: 'PROVEEDOR'; proveedor: string }
  | { tipo: 'UNIDAD'; unidad: string; persona: string | null };

/** El PDF del comprobante (O.4): emitido, con su código de verificación, o todavía pendiente. */
export type DocumentoDelEslabon =
  { emitido: true; id: string; codigo: string } | { emitido: false };

export type ComprobanteDelEslabon = {
  /** «Comprobante de traspaso de custodia», «Acta de entrega», el origen de la adquisición… */
  titulo: string;
  /** Folio del traspaso o de la asignación. */
  folio: string | null;
  /** Detalle del registro, si el usuario lo ve con `asignaciones.ver`, o el historial de la tarjeta. */
  enlace: string | null;
  /** El PDF, si el eslabón lo tiene y el usuario puede descargarlo. */
  documento: DocumentoDelEslabon | null;
};

export type EslabonDeLaCadena = {
  id: string;
  /** Lugar en la cadena: el registro es el 1. */
  posicion: number;
  titulo: string;
  /** Fecha y hora del registro del eslabón. */
  fecha: Date;
  desde: ExtremoDelEslabon;
  hacia: ExtremoDelEslabon;
  /** Quién entregó y quién recibió, el responsable, la recepción o el motivo, según el eslabón. */
  detalles: { etiqueta: string; valor: string }[];
  comprobante: ComprobanteDelEslabon;
  /** Quién lo registró; null si lo hizo la plataforma. */
  registradoPor: string | null;
};

export type CadenaDeCustodia = {
  eslabones: EslabonDeLaCadena[];
  total: number;
  /** Vacíos de toda la cadena (RN-34), no solo de la página. */
  vacios: VacioDeLaCadena[];
};

function esIdentificador(id: string): boolean {
  return z.uuid().safeParse(id).success;
}

const nombreDeLaUnidad = (unidad: UnidadLeida) =>
  unidad ? `${unidad.codigo} · ${unidad.nombre}` : 'Sin unidad registrada';

const motivoDe = (movimiento: MovimientoDeLaCadena) =>
  [movimiento.motivo?.nombre, movimiento.detalle].filter(Boolean).join(': ');

/**
 * Los extremos de un eslabón para revisar la continuidad, con lo que guardó cada movimiento. La
 * anulación de una asignación sale de la persona a cargo solo si la asignación se entregó, según la
 * asignación misma.
 */
function extremosDe(
  movimiento: MovimientoDeLaCadena,
  asignacionesEntregadas: ReadonlySet<string>,
): ExtremosDelEslabon {
  const unidadOrigenId = movimiento.unidadOrigen?.id ?? '';
  const unidadDestinoId = movimiento.unidadDestino?.id ?? '';
  const enLaUnidad = (unidadId: string, personaId: string | null = null): Custodio => ({
    unidadId,
    personaId,
  });
  switch (movimiento.tipo) {
    case 'REGISTRO':
      return { desde: null, hacia: enLaUnidad(unidadDestinoId) };
    case 'ENTREGA':
      return {
        desde: enLaUnidad(unidadOrigenId),
        hacia: enLaUnidad(unidadDestinoId, movimiento.responsableDestino?.id ?? null),
      };
    case 'ANULACION_ASIGNACION': {
      const entregada =
        movimiento.referenciaId !== null && asignacionesEntregadas.has(movimiento.referenciaId);
      return {
        desde: enLaUnidad(
          unidadOrigenId,
          entregada ? (movimiento.responsableOrigen?.id ?? null) : null,
        ),
        hacia: enLaUnidad(unidadDestinoId),
      };
    }
    case 'CAMBIO_ESTADO':
      return {
        desde: enLaUnidad(unidadOrigenId, movimiento.responsableOrigen?.id ?? null),
        hacia: enLaUnidad(unidadOrigenId),
      };
    default:
      return { desde: enLaUnidad(unidadOrigenId), hacia: enLaUnidad(unidadDestinoId) };
  }
}

/** Los extremos como se muestran, con los mismos datos que revisa la continuidad. */
function extremosVisibles(
  movimiento: MovimientoDeLaCadena,
  extremos: ExtremosDelEslabon,
  proveedor: string,
): { desde: ExtremoDelEslabon; hacia: ExtremoDelEslabon } {
  const personaDe = (personaId: string | null) =>
    personaId === null
      ? null
      : ([movimiento.responsableOrigen, movimiento.responsableDestino].find(
          (persona) => persona?.id === personaId,
        )?.name ?? null);
  const unidadDe = (unidadId: string) =>
    nombreDeLaUnidad(
      [movimiento.unidadOrigen, movimiento.unidadDestino].find(
        (unidad) => unidad?.id === unidadId,
      ) ?? null,
    );
  const visible = (custodio: Custodio): ExtremoDelEslabon => ({
    tipo: 'UNIDAD',
    unidad: unidadDe(custodio.unidadId),
    persona: personaDe(custodio.personaId),
  });
  return {
    desde: extremos.desde ? visible(extremos.desde) : { tipo: 'PROVEEDOR', proveedor },
    hacia: visible(extremos.hacia),
  };
}

type RegistroDelEslabon = {
  id: string;
  folio: string;
  rutas: string[];
  fechaEntrega?: Date | null;
};

/**
 * La cadena de custodia de una tarjeta que el usuario ve (D.6, RN-34), con los eslabones de la página
 * y los vacíos de toda la cadena. Null si la tarjeta no existe o está fuera de su alcance.
 */
export async function cadenaDeCustodia(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDeMovimientos,
): Promise<CadenaDeCustodia | null> {
  if (!esIdentificador(id)) return null;
  const tarjeta = await db.tarjeta.findFirst({
    where: { AND: [{ id }, tarjetasVisibles(usuario, PERMISO_PARA_VER)] },
    select: {
      id: true,
      unidadCustodiaId: true,
      responsableCustodiaId: true,
      proveedor: { select: { rut: true, razonSocial: true, nombreFantasia: true } },
      origen: { select: { tipo: true, numero: true } },
    },
  });
  if (!tarjeta) return null;

  // Una tarjeta tiene pocos eslabones (cada asignación suma tres o cuatro): se leen todos, para
  // revisar la continuidad de la cadena completa, y se muestra la página pedida.
  const movimientos = await db.movimientoTarjeta.findMany({
    where: {
      tarjetaId: tarjeta.id,
      OR: [
        { tipo: { in: [...TIPOS_DE_LA_CADENA, 'RECEPCION'] } },
        { tipo: 'CAMBIO_ESTADO', responsableOrigenId: { not: null } },
      ],
    },
    orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
    select: COLUMNAS_DEL_ESLABON,
  });
  const recepciones = new Map(
    movimientos.flatMap((movimiento) =>
      movimiento.tipo === 'RECEPCION' && movimiento.referenciaId
        ? [[movimiento.referenciaId, movimiento.fecha] as const]
        : [],
    ),
  );
  const cadena = movimientos.filter((movimiento) => movimiento.tipo !== 'RECEPCION');
  // Si una asignación anulada se había entregado lo dice la asignación, que conserva su entrega
  // (RN-33), y no la cadena: así, si faltara el eslabón de la entrega, la cadena tendría un vacío.
  const anuladas = [
    ...new Set(
      cadena.flatMap((movimiento) =>
        movimiento.tipo === 'ANULACION_ASIGNACION' && movimiento.referenciaId
          ? [movimiento.referenciaId]
          : [],
      ),
    ),
  ];
  const entregadas =
    anuladas.length === 0
      ? []
      : await db.asignacion.findMany({
          where: { id: { in: anuladas }, fechaEntrega: { not: null } },
          select: { id: true },
        });
  const asignacionesEntregadas = new Set(entregadas.map((asignacion) => asignacion.id));
  const extremos = cadena.map((movimiento) => extremosDe(movimiento, asignacionesEntregadas));
  const vacios = vaciosDeLaCadena(extremos, {
    unidadId: tarjeta.unidadCustodiaId,
    personaId: tarjeta.responsableCustodiaId,
  });

  const conPosicion = cadena.map((movimiento, indice) => ({ movimiento, indice }));
  if (parametros.direccion === 'desc') conPosicion.reverse();
  const inicio = (parametros.pagina - 1) * parametros.tamano;
  const pagina = conPosicion.slice(inicio, inicio + parametros.tamano);

  const registros = await registrosDeLaPagina(
    usuario,
    pagina.map(({ movimiento }) => movimiento),
  );
  const proveedor = etiquetaDeProveedor(tarjeta.proveedor);
  return {
    total: cadena.length,
    vacios,
    eslabones: pagina.map(({ movimiento, indice }) => {
      const { desde, hacia } = extremosVisibles(
        movimiento,
        extremos[indice] ?? extremosDe(movimiento, asignacionesEntregadas),
        proveedor,
      );
      return {
        id: movimiento.id,
        posicion: indice + 1,
        titulo: TITULOS[movimiento.tipo] ?? movimiento.tipo,
        fecha: movimiento.fecha,
        desde,
        hacia,
        detalles: detallesDe(movimiento, {
          recepcion: movimiento.referenciaId ? recepciones.get(movimiento.referenciaId) : undefined,
          hayEslabonSiguiente: indice < cadena.length - 1,
          fechaEntrega: registros.asignacion(movimiento.referenciaId)?.fechaEntrega ?? null,
        }),
        comprobante:
          movimiento.tipo === 'REGISTRO'
            ? {
                titulo: etiquetaDeOrigen(tarjeta.origen),
                folio: null,
                enlace: null,
                documento: null,
              }
            : comprobanteDe(movimiento, registros, tarjeta.id),
        registradoPor: movimiento.usuario?.name ?? null,
      };
    }),
  };
}

/** Datos propios de cada eslabón, con las etiquetas de la pantalla. */
function detallesDe(
  movimiento: MovimientoDeLaCadena,
  {
    recepcion,
    hayEslabonSiguiente,
    fechaEntrega,
  }: { recepcion: Date | undefined; hayEslabonSiguiente: boolean; fechaEntrega: Date | null },
): { etiqueta: string; valor: string }[] {
  const detalles: { etiqueta: string; valor: string }[] = [];
  const agregar = (etiqueta: string, valor: string | null | undefined) => {
    if (valor) detalles.push({ etiqueta, valor });
  };
  switch (movimiento.tipo) {
    case 'TRASPASO_CUSTODIA':
      agregar('Entregó', movimiento.responsableOrigen?.name);
      agregar('Recibió', movimiento.responsableDestino?.name);
      agregar('Observación', movimiento.detalle);
      break;
    case 'ASIGNACION':
      agregar('Responsable', movimiento.responsableDestino?.name);
      break;
    case 'ENTREGA':
      agregar('Fecha de entrega', fechaEntrega ? formatearFechaCalendario(fechaEntrega) : null);
      agregar('Entregó', movimiento.responsableOrigen?.name);
      agregar('Recibió', movimiento.responsableDestino?.name);
      // RN-31: la recepción no bloquea el flujo y queda como evidencia de la entrega.
      agregar(
        'Recepción',
        recepcion
          ? `Confirmada el ${formatearFechaHora(recepcion)}`
          : hayEslabonSiguiente
            ? 'No se confirmó'
            : 'Pendiente de confirmar',
      );
      break;
    case 'ANULACION_ASIGNACION':
    case 'CAMBIO_ESTADO':
      agregar('Motivo', motivoDe(movimiento));
      break;
  }
  return detalles;
}

type RegistrosDeLaPagina = {
  traspaso: (id: string | null) => RegistroDelEslabon | undefined;
  asignacion: (id: string | null) => RegistroDelEslabon | undefined;
  documento: (
    registroId: string,
    plantilla: PlantillaDeDocumento,
  ) => { id: string; codigo: string | null } | undefined;
  puedeVer: (registro: RegistroDelEslabon) => boolean;
  puedeDescargar: (registro: RegistroDelEslabon) => boolean;
};

/** Los traspasos, las asignaciones y los documentos de los eslabones de la página. */
async function registrosDeLaPagina(
  usuario: ContextoDeUsuario,
  movimientos: MovimientoDeLaCadena[],
): Promise<RegistrosDeLaPagina> {
  const idsDe = (tipo: string) => [
    ...new Set(
      movimientos.flatMap((movimiento) =>
        movimiento.referenciaTipo === tipo && movimiento.referenciaId
          ? [movimiento.referenciaId]
          : [],
      ),
    ),
  ];
  const [idsDeTraspasos, idsDeAsignaciones] = [idsDe('Traspaso'), idsDe('Asignacion')];
  const rutas = { select: { ruta: true } } as const;
  const [traspasos, asignaciones, documentos] = await Promise.all([
    idsDeTraspasos.length === 0
      ? []
      : db.traspaso.findMany({
          where: { id: { in: idsDeTraspasos } },
          select: { id: true, folio: true, unidadOrigen: rutas, unidadDestino: rutas },
        }),
    idsDeAsignaciones.length === 0
      ? []
      : db.asignacion.findMany({
          where: { id: { in: idsDeAsignaciones } },
          select: {
            id: true,
            folio: true,
            fechaEntrega: true,
            unidadOrigen: rutas,
            unidadDestino: rutas,
          },
        }),
    idsDeTraspasos.length + idsDeAsignaciones.length === 0
      ? []
      : db.documento.findMany({
          where: {
            plantilla: { not: null },
            OR: [
              { traspasoId: { in: idsDeTraspasos } },
              { asignacionId: { in: idsDeAsignaciones } },
            ],
          },
          select: {
            id: true,
            plantilla: true,
            codigoVerificacion: true,
            traspasoId: true,
            asignacionId: true,
          },
        }),
  ]);
  const comoRegistro = (registro: {
    id: string;
    folio: string;
    unidadOrigen: { ruta: string };
    unidadDestino: { ruta: string };
    fechaEntrega?: Date | null;
  }): RegistroDelEslabon => ({
    id: registro.id,
    folio: registro.folio,
    rutas: [registro.unidadOrigen.ruta, registro.unidadDestino.ruta],
    fechaEntrega: registro.fechaEntrega ?? null,
  });
  const porId = (registros: RegistroDelEslabon[]) =>
    new Map(registros.map((registro) => [registro.id, registro]));
  const deTraspasos = porId(traspasos.map(comoRegistro));
  const deAsignaciones = porId(asignaciones.map(comoRegistro));
  const enAlcance = (permiso: ClaveDePermiso, registro: RegistroDelEslabon) =>
    registro.rutas.some((ruta) => estaEnAlcance(usuario, permiso, ruta));
  return {
    traspaso: (id) => (id ? deTraspasos.get(id) : undefined),
    asignacion: (id) => (id ? deAsignaciones.get(id) : undefined),
    documento: (registroId, plantilla) => {
      const documento = documentos.find(
        (candidato) =>
          candidato.plantilla === plantilla &&
          (candidato.traspasoId === registroId || candidato.asignacionId === registroId),
      );
      return documento ? { id: documento.id, codigo: documento.codigoVerificacion } : undefined;
    },
    puedeVer: (registro) => enAlcance(PERMISO_PARA_VER_EL_REGISTRO, registro),
    puedeDescargar: (registro) => enAlcance(PERMISO_PARA_DESCARGAR, registro),
  };
}

/**
 * El comprobante de un traspaso, una asignación, una entrega o una anulación: el registro con su
 * folio, enlazado si el usuario lo ve, y su PDF si lo tiene y el usuario lo puede descargar.
 */
function comprobanteDe(
  movimiento: MovimientoDeLaCadena,
  registros: RegistrosDeLaPagina,
  tarjetaId: string,
): ComprobanteDelEslabon {
  if (movimiento.tipo === 'CAMBIO_ESTADO') {
    // La anulación de la tarjeta queda en su historial: el evento con su usuario y su motivo.
    return {
      titulo: 'Historial de la tarjeta',
      folio: null,
      enlace: `/tarjetas/${tarjetaId}/historial`,
      documento: null,
    };
  }
  const esTraspaso = movimiento.tipo === 'TRASPASO_CUSTODIA';
  const registro = esTraspaso
    ? registros.traspaso(movimiento.referenciaId)
    : registros.asignacion(movimiento.referenciaId);
  const plantilla = PLANTILLA_DEL_ESLABON[movimiento.tipo];
  const titulo = plantilla
    ? PLANTILLAS_DE_DOCUMENTO[plantilla].titulo
    : (TITULOS[movimiento.tipo] ?? movimiento.tipo);
  if (!registro) return { titulo, folio: null, enlace: null, documento: null };
  const documento =
    plantilla && registros.puedeDescargar(registro)
      ? registros.documento(registro.id, plantilla)
      : null;
  return {
    titulo,
    folio: registro.folio,
    enlace: registros.puedeVer(registro)
      ? esTraspaso
        ? `/asignaciones/traspasos/${registro.id}`
        : `/asignaciones/${registro.id}`
      : null,
    documento:
      documento === null
        ? null
        : documento?.codigo
          ? { emitido: true, id: documento.id, codigo: documento.codigo }
          : { emitido: false },
  };
}

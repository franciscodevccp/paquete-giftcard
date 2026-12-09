import { z } from 'zod';

import type { EstadoAsignacion, Prisma } from '@/generated/prisma/client';
import { impedimentoParaEntregar } from '@/lib/asignaciones';
import { buscarTransicion, type ReglaDeTransicion } from '@/lib/estados-de-tarjeta';
import { diaEnChileComoFecha, periodoEnChile } from '@/lib/fechas';
import { formatearFecha } from '@/lib/formato';
import type { ConfiguracionDeListado, ParametrosDeListado } from '@/lib/listados';
import { aTextoDeDia, normalizarIdentificador } from '@/lib/tarjetas';
import { ESTADOS_DE_ASIGNACION } from '@/server/configuracion/estados';
import { db } from '@/server/db';
import { leerParametros } from '@/server/parametros';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import {
  estaEnAlcance,
  exigirPermiso,
  tienePermiso,
  unidadesEnAlcance,
} from '@/server/permisos/verificar';

import { documentosParaDescargar, type DocumentoParaDescargar } from './documentos';
import { etiquetasDeEstados, type EtiquetaDeEstado } from './estados';
import { motivosParaElegir, type OpcionDeMotivo } from './tarjetas';

/**
 * Asignaciones de tarjetas (D.1 a D.4; RN-27 a RN-31): el listado, el detalle de cada asignación,
 * con su entrega y su recepción, y lo que necesita el asistente de una asignación nueva. Una asignación se ve con `asignaciones.ver`
 * sobre su unidad de origen o la de destino; el asistente ofrece solo lo que está en el alcance de
 * `asignaciones.crear` (docs/03-roles-y-permisos.md, «Reglas de alcance»).
 */

const PERMISO_PARA_VER: ClaveDePermiso = 'asignaciones.ver';
const PERMISO_PARA_ASIGNAR: ClaveDePermiso = 'asignaciones.crear';
const PERMISO_PARA_ANULAR: ClaveDePermiso = 'asignaciones.anular';
const PERMISO_PARA_ENTREGAR: ClaveDePermiso = 'asignaciones.registrar_entrega';
const PERMISO_PARA_CONFIRMAR: ClaveDePermiso = 'asignaciones.confirmar_recepcion';

/** Estado de las tarjetas que se asignan (RN-02). */
const ESTADO_QUE_SE_ASIGNA = 'DISPONIBLE';

type Opcion = { valor: string; etiqueta: string };

const nombreDe = (registro: { codigo: string; nombre: string }) =>
  `${registro.codigo} · ${registro.nombre}`;

const ESTADO_DESCONOCIDO: EtiquetaDeEstado = { etiqueta: '', tono: 'neutro' };

function esIdentificador(id: string): boolean {
  return z.uuid().safeParse(id).success;
}

/** Las asignaciones que el usuario ve: su unidad de origen o la de destino está en su alcance. */
function asignacionesVisibles(usuario: ContextoDeUsuario): Prisma.AsignacionWhereInput {
  const alcance = unidadesEnAlcance(usuario, PERMISO_PARA_VER);
  return { OR: [{ unidadOrigen: alcance }, { unidadDestino: alcance }] };
}

/** Tarjetas que se pueden asignar hoy: Disponibles y sin vencer (RN-02). */
function asignablesHoy(ahora: Date): Prisma.TarjetaWhereInput {
  return {
    estado: ESTADO_QUE_SE_ASIGNA,
    OR: [{ fechaVencimiento: null }, { fechaVencimiento: { gte: diaEnChileComoFecha(ahora) } }],
  };
}

/** Rutas de la unidad y de sus superiores: `/nac/r08/` da `/nac/` y `/nac/r08/`. */
function rutasHastaLaRaiz(ruta: string): string[] {
  const partes = ruta.split('/').filter(Boolean);
  return partes.map((_, indice) => `/${partes.slice(0, indice + 1).join('/')}/`);
}

function etiquetaDe(etiquetas: Map<string, EtiquetaDeEstado>, codigo: string) {
  return etiquetas.get(codigo) ?? { ...ESTADO_DESCONOCIDO, etiqueta: codigo };
}

// Listado (`/asignaciones`)

export const LISTADO_DE_ASIGNACIONES = {
  ordenes: ['fecha', 'tarjetas'],
  ordenPorDefecto: 'fecha',
  direccionPorDefecto: 'desc',
  filtros: {
    estado: ESTADOS_DE_ASIGNACION,
    /** Unidad de origen o de destino. */
    unidad: 'identificador',
    /** Fecha de asignación, desde y hasta, en días de Chile. */
    desde: 'dia',
    hasta: 'dia',
    /** «A mi cargo»: las asignaciones de las que el usuario es responsable (T3.3). */
    responsable: ['YO'],
  },
} as const satisfies ConfiguracionDeListado<string, string>;

/** Opciones del filtro «Responsable» del listado. */
export const OPCIONES_DE_RESPONSABLE: Opcion[] = [{ valor: 'YO', etiqueta: 'A mi cargo' }];

export type OrdenDeAsignaciones = (typeof LISTADO_DE_ASIGNACIONES.ordenes)[number];
export type FiltroDeAsignaciones = keyof typeof LISTADO_DE_ASIGNACIONES.filtros;
/** La búsqueda (`q`) es por folio, sin distinguir mayúsculas. */
export type ParametrosDeAsignaciones = ParametrosDeListado<
  OrdenDeAsignaciones,
  FiltroDeAsignaciones
>;

export type FilaDeAsignacion = {
  id: string;
  folio: string;
  fecha: Date;
  centro: string;
  responsable: string;
  tarjetas: number;
  /** Suma del monto asignado de sus tarjetas al momento de la asignación. */
  montoTotal: number;
  estado: EtiquetaDeEstado;
  /** Día de la entrega (D.3), o null si todavía no se entrega. */
  fechaEntrega: Date | null;
};

function ordenDeAsignaciones(
  orden: OrdenDeAsignaciones,
  direccion: 'asc' | 'desc',
): Prisma.AsignacionOrderByWithRelationInput[] {
  if (orden === 'tarjetas') {
    return [{ tarjetas: { _count: direccion } }, { fechaAsignacion: 'desc' }, { id: 'desc' }];
  }
  return [{ fechaAsignacion: direccion }, { id: direccion }];
}

/** Asignaciones del alcance del usuario, con los filtros y el orden pedidos, de a una página. */
export async function listarAsignaciones(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeAsignaciones,
): Promise<{ filas: FilaDeAsignacion[]; total: number }> {
  exigirPermiso(usuario, PERMISO_PARA_VER);
  const { busqueda, filtros } = parametros;
  const folio = busqueda.replace(/\s+/g, '');
  const where: Prisma.AsignacionWhereInput = {
    AND: [
      asignacionesVisibles(usuario),
      folio ? { folio: { contains: folio, mode: 'insensitive' } } : {},
      filtros.estado ? { estado: filtros.estado as EstadoAsignacion } : {},
      filtros.unidad
        ? { OR: [{ unidadOrigenId: filtros.unidad }, { unidadDestinoId: filtros.unidad }] }
        : {},
      filtros.desde || filtros.hasta
        ? { fechaAsignacion: periodoEnChile(filtros.desde, filtros.hasta) }
        : {},
      filtros.responsable === 'YO' ? { responsableId: usuario.id } : {},
    ],
  };
  const [total, asignaciones, etiquetas] = await Promise.all([
    db.asignacion.count({ where }),
    db.asignacion.findMany({
      where,
      orderBy: ordenDeAsignaciones(parametros.orden, parametros.direccion),
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: {
        id: true,
        folio: true,
        fechaAsignacion: true,
        fechaEntrega: true,
        estado: true,
        centroResponsabilidad: { select: { codigo: true, nombre: true } },
        responsable: { select: { name: true } },
        _count: { select: { tarjetas: true } },
      },
    }),
    etiquetasDeEstados(usuario, PERMISO_PARA_VER, 'ASIGNACION'),
  ]);
  const montos = await db.asignacionTarjeta.groupBy({
    by: ['asignacionId'],
    where: { asignacionId: { in: asignaciones.map((asignacion) => asignacion.id) } },
    _sum: { monto: true },
  });
  const montoDe = new Map(montos.map((fila) => [fila.asignacionId, fila._sum.monto ?? 0]));
  return {
    total,
    filas: asignaciones.map((asignacion) => ({
      id: asignacion.id,
      folio: asignacion.folio,
      fecha: asignacion.fechaAsignacion,
      centro: nombreDe(asignacion.centroResponsabilidad),
      responsable: asignacion.responsable.name,
      tarjetas: asignacion._count.tarjetas,
      montoTotal: montoDe.get(asignacion.id) ?? 0,
      estado: etiquetaDe(etiquetas, asignacion.estado),
      fechaEntrega: asignacion.fechaEntrega,
    })),
  };
}

/** Opciones de los filtros del listado: los estados y las unidades del alcance del usuario. */
export async function opcionesDelListadoDeAsignaciones(
  usuario: ContextoDeUsuario,
): Promise<{ estados: Opcion[]; unidades: Opcion[] }> {
  exigirPermiso(usuario, PERMISO_PARA_VER);
  const [etiquetas, unidades] = await Promise.all([
    etiquetasDeEstados(usuario, PERMISO_PARA_VER, 'ASIGNACION'),
    db.unidadOrganizacional.findMany({
      where: unidadesEnAlcance(usuario, PERMISO_PARA_VER),
      orderBy: { codigo: 'asc' },
      select: { id: true, codigo: true, nombre: true },
    }),
  ]);
  return {
    estados: ESTADOS_DE_ASIGNACION.map((codigo) => ({
      valor: codigo,
      etiqueta: etiquetaDe(etiquetas, codigo).etiqueta,
    })),
    unidades: unidades.map((unidad) => ({ valor: unidad.id, etiqueta: nombreDe(unidad) })),
  };
}

// Detalle (`/asignaciones/[id]`)

export type TarjetaDeLaAsignacion = {
  id: string;
  identificador: string;
  /** Código interno del beneficiario, o null si no corresponde. */
  beneficiario: string | null;
  /** Monto asignado al momento de la asignación. */
  monto: number;
  /**
   * La tarjeta sigue en la asignación. Al anularla, ninguna sigue; antes, una tarjeta anulada sale
   * de la asignación y las demás siguen (docs/05, supuestos de T3.3).
   */
  vigente: boolean;
};

/** La entrega de las tarjetas al responsable (D.3; RN-30, S-04). */
export type DatosDeLaEntrega = {
  /** Día de la entrega. */
  fecha: Date;
  entregadoPor: string;
  recibidoPor: string;
  /** La fecha de entrega más el plazo de rendición vigente al registrarla. */
  fechaLimiteRendicion: Date;
  /** Fecha y hora en que quien recibió confirmó la recepción (RN-31), o null si está pendiente. */
  recepcionConfirmada: Date | null;
};

/** Lo que ofrece «Registrar entrega». El servidor lo vuelve a comprobar. */
export type DatosParaEntregar = {
  /** Quién recibe: el responsable de la asignación (RN-30, RN-31). No se cambia. */
  recibe: string;
  /** Usuarios activos del alcance que pueden entregar: de la unidad de destino o de una superior. */
  personas: Opcion[];
  /** Quien registra, si puede entregar; si no, vacío. */
  porOmision: string;
  /** Hoy y el día de la asignación, en Chile («aaaa-mm-dd»): los límites de la fecha de entrega. */
  hoy: string;
  minimo: string;
  /** Días corridos del plazo de rendición vigente (S-04), para anticipar la fecha límite. */
  plazoDias: number;
};

export type DetalleDeAsignacion = {
  id: string;
  folio: string;
  version: number;
  fecha: Date;
  estado: { codigo: string } & EtiquetaDeEstado;
  centro: string;
  unidadOrigen: string;
  unidadDestino: string;
  responsable: { nombre: string; cargo: string | null };
  finalidad: string;
  finalidadDetalle: string | null;
  registradoPor: string | null;
  anulacion: { motivo: string; detalle: string | null; fecha: Date; por: string | null } | null;
  /** La entrega, o null si todavía no se registra. */
  entrega: DatosDeLaEntrega | null;
  tarjetas: TarjetaDeLaAsignacion[];
  montoTotal: number;
  /** El usuario abre las fichas de las tarjetas: tiene `tarjetas.ver`. */
  enlazarTarjetas: boolean;
  /** Tarjetas vigentes que están Vencidas: al anular, vuelven a la unidad de origen sin cambiar de estado. */
  vencidas: number;
  /**
   * «Anular asignación», si se ofrece: sus motivos. Solo con tarjetas vigentes. El servidor la vuelve
   * a comprobar.
   */
  anular: { motivos: OpcionDeMotivo[] } | null;
  /** «Registrar entrega», si se ofrece: en una asignación Emitida, sin `impedimentoDeEntrega`. */
  registrarEntrega: DatosParaEntregar | null;
  /**
   * En una asignación Emitida con tarjetas vigentes, lo que impide entregarla (una tarjeta Bloqueada
   * o Vencida), con el mensaje del servidor. Null si nada lo impide.
   */
  impedimentoDeEntrega: string | null;
  /** «Confirmar recepción» se ofrece: solo a quien recibió las tarjetas (RN-31), si quedan vigentes. */
  confirmarRecepcion: boolean;
  /**
   * El comprobante de asignación y, después de la entrega, el acta de entrega (D.5, O.4), para quien
   * puede descargarlos; si no, null.
   */
  documentos: DocumentoParaDescargar[] | null;
};

/** Folio de una asignación que el usuario ve, o null si no existe o está fuera de su alcance. */
export async function buscarAsignacionVisible(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<{ id: string; folio: string } | null> {
  if (!tienePermiso(usuario, PERMISO_PARA_VER) || !esIdentificador(id)) return null;
  return db.asignacion.findFirst({
    where: { AND: [{ id }, asignacionesVisibles(usuario)] },
    select: { id: true, folio: true },
  });
}

/**
 * «Anular asignación» (RN-08, RN-33): se ofrece en una asignación no anulada, a quien tiene
 * `asignaciones.anular` sobre su unidad de origen, mientras la transición de Asignada a Disponible
 * esté habilitada.
 */
async function anulacionPosible(
  usuario: ContextoDeUsuario,
  asignacion: { estado: string; rutaDeOrigen: string },
): Promise<{ motivos: OpcionDeMotivo[] } | null> {
  if (asignacion.estado === 'ANULADA') return null;
  if (!estaEnAlcance(usuario, PERMISO_PARA_ANULAR, asignacion.rutaDeOrigen)) return null;
  const reglas: ReglaDeTransicion[] = await db.transicionConfig.findMany({
    where: { entidad: 'TARJETA', desde: 'ASIGNADA', hacia: 'DISPONIBLE' },
    select: {
      regla: true,
      desde: true,
      hacia: true,
      accion: true,
      permisoClave: true,
      automatica: true,
      activa: true,
    },
  });
  const resultado = buscarTransicion(reglas, 'ASIGNADA', 'DISPONIBLE', 'PERSONA');
  if (!resultado.permitida) return null;
  return {
    motivos: await motivosParaElegir(usuario, PERMISO_PARA_ANULAR, 'MOTIVO_ANULACION_ASIGNACION'),
  };
}

/**
 * «Registrar entrega» (D.3; RN-30, supuestos de T3.3): se ofrece en una asignación Emitida, a quien
 * tiene `asignaciones.registrar_entrega` sobre su unidad de destino, con las personas que pueden
 * entregar: usuarios activos del alcance de ese permiso, de la unidad de destino o de una superior,
 * salvo quien recibe.
 */
async function entregaPosible(
  usuario: ContextoDeUsuario,
  asignacion: {
    estado: string;
    fecha: Date;
    responsableId: string;
    responsable: string;
    rutaDeDestino: string;
  },
  ahora: Date,
): Promise<DatosParaEntregar | null> {
  if (asignacion.estado !== 'EMITIDA') return null;
  if (!estaEnAlcance(usuario, PERMISO_PARA_ENTREGAR, asignacion.rutaDeDestino)) return null;
  const [personas, parametros] = await Promise.all([
    db.user.findMany({
      where: {
        estado: 'ACTIVO',
        id: { not: asignacion.responsableId },
        unidadPrincipal: {
          AND: [
            unidadesEnAlcance(usuario, PERMISO_PARA_ENTREGAR),
            { ruta: { in: rutasHastaLaRaiz(asignacion.rutaDeDestino) } },
          ],
        },
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true, unidadPrincipal: { select: { codigo: true } } },
    }),
    leerParametros(['rendicion.plazo_dias']),
  ]);
  return {
    recibe: asignacion.responsable,
    personas: personas.map((persona) => ({
      valor: persona.id,
      etiqueta: `${persona.name} · ${persona.unidadPrincipal.codigo}`,
    })),
    porOmision: personas.some((persona) => persona.id === usuario.id) ? usuario.id : '',
    hoy: aTextoDeDia(diaEnChileComoFecha(ahora)),
    minimo: aTextoDeDia(diaEnChileComoFecha(asignacion.fecha)),
    plazoDias: parametros['rendicion.plazo_dias'],
  };
}

/**
 * Detalle de una asignación que el usuario ve (D.1 a D.4): sus datos, su entrega y su recepción, y
 * sus tarjetas, con el beneficiario y el monto asignado de cada una. Null si no existe o está fuera
 * de su alcance.
 */
export async function obtenerDetalleDeAsignacion(
  usuario: ContextoDeUsuario,
  id: string,
  ahora: Date = new Date(),
): Promise<DetalleDeAsignacion | null> {
  if (!tienePermiso(usuario, PERMISO_PARA_VER) || !esIdentificador(id)) return null;
  const asignacion = await db.asignacion.findFirst({
    where: { AND: [{ id }, asignacionesVisibles(usuario)] },
    select: {
      id: true,
      folio: true,
      version: true,
      fechaAsignacion: true,
      estado: true,
      finalidadDetalle: true,
      detalleAnulacion: true,
      anuladaEn: true,
      responsableId: true,
      fechaEntrega: true,
      fechaLimiteRendicion: true,
      recibidoPorId: true,
      recepcionConfirmadaEn: true,
      centroResponsabilidad: { select: { codigo: true, nombre: true } },
      unidadOrigen: { select: { codigo: true, nombre: true, ruta: true } },
      unidadDestino: { select: { codigo: true, nombre: true, ruta: true } },
      responsable: { select: { name: true, cargo: true } },
      entregadoPor: { select: { name: true } },
      recibidoPor: { select: { name: true } },
      finalidad: { select: { nombre: true } },
      motivoAnulacion: { select: { nombre: true } },
      anuladaPor: { select: { name: true } },
      creadoPor: { select: { name: true } },
    },
  });
  if (!asignacion) return null;
  const [filas, etiquetas, etiquetasDeTarjeta, anular, entregaOfrecida, documentos] =
    await Promise.all([
      db.asignacionTarjeta.findMany({
        where: { asignacionId: asignacion.id },
        orderBy: { tarjeta: { identificador: 'asc' } },
        select: {
          monto: true,
          activa: true,
          tarjeta: {
            select: { id: true, identificador: true, estado: true, fechaVencimiento: true },
          },
          beneficiario: { select: { codigo: true } },
        },
      }),
      etiquetasDeEstados(usuario, PERMISO_PARA_VER, 'ASIGNACION'),
      etiquetasDeEstados(usuario, PERMISO_PARA_VER, 'TARJETA'),
      anulacionPosible(usuario, {
        estado: asignacion.estado,
        rutaDeOrigen: asignacion.unidadOrigen.ruta,
      }),
      entregaPosible(
        usuario,
        {
          estado: asignacion.estado,
          fecha: asignacion.fechaAsignacion,
          responsableId: asignacion.responsableId,
          responsable: asignacion.responsable.name,
          rutaDeDestino: asignacion.unidadDestino.ruta,
        },
        ahora,
      ),
      documentosParaDescargar(
        usuario,
        { asignacionId: asignacion.id },
        [asignacion.unidadOrigen.ruta, asignacion.unidadDestino.ruta],
        asignacion.fechaEntrega
          ? ['COMPROBANTE_ASIGNACION', 'ACTA_ENTREGA']
          : ['COMPROBANTE_ASIGNACION'],
      ),
    ]);
  const tarjetas = filas.map((fila) => ({
    id: fila.tarjeta.id,
    identificador: fila.tarjeta.identificador,
    beneficiario: fila.beneficiario?.codigo ?? null,
    monto: fila.monto,
    vigente: fila.activa,
  }));
  // Las acciones obran sobre las tarjetas vigentes: sin ellas, ninguna se ofrece (revisión de T3.3).
  const vigentes = filas.filter((fila) => fila.activa).map((fila) => fila.tarjeta);
  const impedimentoDeEntrega =
    asignacion.estado === 'EMITIDA' && vigentes.length > 0
      ? impedimentoParaEntregar(
          vigentes,
          (estado) => etiquetasDeTarjeta.get(estado)?.etiqueta ?? estado,
          diaEnChileComoFecha(ahora),
        )
      : null;
  const { fechaEntrega, fechaLimiteRendicion, entregadoPor, recibidoPor } = asignacion;
  return {
    id: asignacion.id,
    folio: asignacion.folio,
    version: asignacion.version,
    fecha: asignacion.fechaAsignacion,
    estado: { codigo: asignacion.estado, ...etiquetaDe(etiquetas, asignacion.estado) },
    centro: nombreDe(asignacion.centroResponsabilidad),
    unidadOrigen: nombreDe(asignacion.unidadOrigen),
    unidadDestino: nombreDe(asignacion.unidadDestino),
    responsable: { nombre: asignacion.responsable.name, cargo: asignacion.responsable.cargo },
    finalidad: asignacion.finalidad.nombre,
    finalidadDetalle: asignacion.finalidadDetalle,
    registradoPor: asignacion.creadoPor?.name ?? null,
    anulacion:
      asignacion.estado === 'ANULADA' && asignacion.anuladaEn
        ? {
            motivo: asignacion.motivoAnulacion?.nombre ?? '',
            detalle: asignacion.detalleAnulacion,
            fecha: asignacion.anuladaEn,
            por: asignacion.anuladaPor?.name ?? null,
          }
        : null,
    entrega:
      fechaEntrega && fechaLimiteRendicion && entregadoPor && recibidoPor
        ? {
            fecha: fechaEntrega,
            entregadoPor: entregadoPor.name,
            recibidoPor: recibidoPor.name,
            fechaLimiteRendicion,
            recepcionConfirmada: asignacion.recepcionConfirmadaEn,
          }
        : null,
    tarjetas,
    montoTotal: tarjetas.reduce((suma, tarjeta) => suma + tarjeta.monto, 0),
    enlazarTarjetas: tienePermiso(usuario, 'tarjetas.ver'),
    vencidas: vigentes.filter((tarjeta) => tarjeta.estado === 'VENCIDA').length,
    anular: vigentes.length > 0 ? anular : null,
    registrarEntrega: vigentes.length > 0 && !impedimentoDeEntrega ? entregaOfrecida : null,
    impedimentoDeEntrega,
    confirmarRecepcion:
      vigentes.length > 0 &&
      asignacion.estado === 'ENTREGADA' &&
      asignacion.recibidoPorId === usuario.id &&
      estaEnAlcance(usuario, PERMISO_PARA_CONFIRMAR, asignacion.unidadDestino.ruta),
    documentos,
  };
}

// Asignación nueva (`/asignaciones/nueva`)

/** Paso 1: tarjetas Disponibles y sin vencer de la unidad de origen, para elegir las de la asignación. */
export const LISTADO_DE_TARJETAS_PARA_ASIGNAR = {
  ordenes: ['identificador'],
  ordenPorDefecto: 'identificador',
  filtros: { origen: 'identificador', lote: 'identificador' },
} as const satisfies ConfiguracionDeListado<string, string>;

export type ParametrosDeTarjetasParaAsignar = ParametrosDeListado<
  'identificador',
  keyof typeof LISTADO_DE_TARJETAS_PARA_ASIGNAR.filtros
>;

export type TarjetaParaAsignar = {
  id: string;
  identificador: string;
  montoInicial: number;
  fechaVencimiento: Date | null;
  /** Archivo del lote de carga, o null si se registró una a una. */
  lote: string | null;
};

export type UnidadParaAsignar = Opcion & { ruta: string };

/** Unidades del alcance de `asignaciones.crear` que custodian tarjetas Disponibles y sin vencer. */
export async function origenesParaAsignar(
  usuario: ContextoDeUsuario,
  ahora: Date = new Date(),
): Promise<Opcion[]> {
  exigirPermiso(usuario, PERMISO_PARA_ASIGNAR);
  const origenes = await db.unidadOrganizacional.findMany({
    where: {
      AND: [
        unidadesEnAlcance(usuario, PERMISO_PARA_ASIGNAR),
        { tarjetas: { some: asignablesHoy(ahora) } },
      ],
    },
    orderBy: { codigo: 'asc' },
    select: { id: true, codigo: true, nombre: true },
  });
  return origenes.map((unidad) => ({ valor: unidad.id, etiqueta: nombreDe(unidad) }));
}

/** La unidad de origen elegida, si está en el alcance de `asignaciones.crear`. */
async function origenDeLaAsignacion(
  usuario: ContextoDeUsuario,
  origenId: string | undefined,
): Promise<UnidadParaAsignar | null> {
  if (!origenId || !esIdentificador(origenId)) return null;
  const origen = await db.unidadOrganizacional.findFirst({
    where: { AND: [{ id: origenId }, unidadesEnAlcance(usuario, PERMISO_PARA_ASIGNAR)] },
    select: { id: true, codigo: true, nombre: true, ruta: true },
  });
  if (!origen || !estaEnAlcance(usuario, PERMISO_PARA_ASIGNAR, origen.ruta)) return null;
  return { valor: origen.id, etiqueta: nombreDe(origen), ruta: origen.ruta };
}

export type TarjetasParaAsignar = {
  origen: UnidadParaAsignar;
  filas: TarjetaParaAsignar[];
  total: number;
  /** Lotes de carga con tarjetas para asignar en la unidad de origen, para el filtro. */
  lotes: Opcion[];
  /** La tarjeta que llega desde «Asignar» en su ficha, si se puede asignar desde este origen. */
  preseleccion: { id: string; identificador: string; montoInicial: number } | null;
};

/**
 * Paso 1 (RN-02, RN-27): tarjetas Disponibles y sin vencer que custodia la unidad de origen, con
 * búsqueda por identificador, filtro por lote y paginación. Null si no se eligió la unidad o está
 * fuera del alcance de `asignaciones.crear`.
 */
export async function tarjetasParaAsignar(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeTarjetasParaAsignar,
  preseleccionId?: string,
  ahora: Date = new Date(),
): Promise<TarjetasParaAsignar | null> {
  exigirPermiso(usuario, PERMISO_PARA_ASIGNAR);
  const origen = await origenDeLaAsignacion(usuario, parametros.filtros.origen);
  if (!origen) return null;

  const asignables: Prisma.TarjetaWhereInput = {
    AND: [{ unidadCustodiaId: origen.valor }, asignablesHoy(ahora)],
  };
  const identificador = normalizarIdentificador(parametros.busqueda);
  const where: Prisma.TarjetaWhereInput = {
    AND: [
      asignables,
      identificador ? { identificador: { contains: identificador } } : {},
      parametros.filtros.lote ? { loteCargaId: parametros.filtros.lote } : {},
    ],
  };
  const [total, tarjetas, lotes, preseleccion] = await Promise.all([
    db.tarjeta.count({ where }),
    db.tarjeta.findMany({
      where,
      orderBy: { identificador: parametros.direccion },
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: {
        id: true,
        identificador: true,
        montoInicial: true,
        fechaVencimiento: true,
        loteCarga: {
          select: {
            documentos: { select: { nombreOriginal: true }, orderBy: { subidoEn: 'asc' }, take: 1 },
          },
        },
      },
    }),
    db.loteCarga.findMany({
      where: { tarjetas: { some: asignables } },
      orderBy: [{ creadoEn: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        creadoEn: true,
        documentos: { select: { nombreOriginal: true }, orderBy: { subidoEn: 'asc' }, take: 1 },
      },
    }),
    preseleccionId && esIdentificador(preseleccionId)
      ? db.tarjeta.findFirst({
          where: { AND: [{ id: preseleccionId }, asignables] },
          select: { id: true, identificador: true, montoInicial: true },
        })
      : null,
  ]);
  return {
    origen,
    total,
    filas: tarjetas.map((tarjeta) => ({
      id: tarjeta.id,
      identificador: tarjeta.identificador,
      montoInicial: tarjeta.montoInicial,
      fechaVencimiento: tarjeta.fechaVencimiento,
      lote: tarjeta.loteCarga
        ? (tarjeta.loteCarga.documentos[0]?.nombreOriginal ?? 'Sin archivo')
        : null,
    })),
    lotes: lotes.map((lote) => ({
      valor: lote.id,
      etiqueta: `${lote.documentos[0]?.nombreOriginal ?? 'Sin archivo'} · ${formatearFecha(lote.creadoEn)}`,
    })),
    preseleccion,
  };
}

/** Un centro de responsabilidad para elegir: su unidad decide quién puede ser responsable. */
export type CentroParaAsignar = Opcion & { unidad: UnidadParaAsignar };

/** Una persona que puede ser responsable: su unidad principal decide de qué centros. */
export type PersonaParaAsignar = Opcion & { ruta: string };

export type DatosParaAsignar = {
  origen: UnidadParaAsignar;
  /** Centros activos de la unidad de origen o de sus dependientes, en unidades activas. */
  centros: CentroParaAsignar[];
  /** Usuarios activos del alcance, de la unidad de origen, de sus superiores o de sus dependientes. */
  personas: PersonaParaAsignar[];
  /** Valores activos de «Finalidades de asignación». */
  finalidades: OpcionDeMotivo[];
};

/**
 * Pasos 2 y 3 (D.1, D.2, D.4; supuestos de T3.2): lo que se elige para la unidad de origen, dentro
 * del alcance de `asignaciones.crear`. Null si la unidad no se eligió o está fuera del alcance.
 */
export async function datosParaAsignar(
  usuario: ContextoDeUsuario,
  origenId: string | undefined,
): Promise<DatosParaAsignar | null> {
  exigirPermiso(usuario, PERMISO_PARA_ASIGNAR);
  const origen = await origenDeLaAsignacion(usuario, origenId);
  if (!origen) return null;
  const alcance = unidadesEnAlcance(usuario, PERMISO_PARA_ASIGNAR);
  const [centros, personas, finalidades] = await Promise.all([
    db.centroResponsabilidad.findMany({
      where: {
        activo: true,
        unidad: { AND: [alcance, { activa: true, ruta: { startsWith: origen.ruta } }] },
      },
      orderBy: { codigo: 'asc' },
      select: {
        id: true,
        codigo: true,
        nombre: true,
        unidad: { select: { id: true, codigo: true, nombre: true, ruta: true } },
      },
    }),
    db.user.findMany({
      where: {
        estado: 'ACTIVO',
        unidadPrincipal: {
          AND: [
            alcance,
            {
              OR: [
                { ruta: { startsWith: origen.ruta } },
                { ruta: { in: rutasHastaLaRaiz(origen.ruta) } },
              ],
            },
          ],
        },
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true, unidadPrincipal: { select: { codigo: true, ruta: true } } },
    }),
    motivosParaElegir(usuario, PERMISO_PARA_ASIGNAR, 'FINALIDAD_ASIGNACION'),
  ]);
  return {
    origen,
    centros: centros.map((centro) => ({
      valor: centro.id,
      etiqueta: nombreDe(centro),
      unidad: {
        valor: centro.unidad.id,
        etiqueta: nombreDe(centro.unidad),
        ruta: centro.unidad.ruta,
      },
    })),
    personas: personas.map((persona) => ({
      valor: persona.id,
      etiqueta: `${persona.name} · ${persona.unidadPrincipal.codigo}`,
      ruta: persona.unidadPrincipal.ruta,
    })),
    finalidades,
  };
}

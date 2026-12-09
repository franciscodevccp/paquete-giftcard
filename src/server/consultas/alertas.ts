import { z } from 'zod';

import type { EstadoAlerta, Prisma, TipoAlerta } from '@/generated/prisma/client';
import {
  ANTIGUEDADES_DE_ALERTA,
  enlaceDeAlerta,
  LECTURAS_DE_NOTIFICACION,
  PREFERENCIA_INICIAL,
  SEVERIDADES_DE_ALERTA,
  SIEMPRE_EN_LA_PLATAFORMA,
  TIPOS_DE_ALERTA,
  TONO_DE_SEVERIDAD,
  type PreferenciaDeNotificacion,
  type ResumenDeLaCampana,
} from '@/lib/alertas';
import type { TonoDeEstado } from '@/lib/estados';
import { inicioDelDiaDe } from '@/lib/fechas';
import type { ConfiguracionDeListado, ParametrosDeListado } from '@/lib/listados';
import { DEFINICIONES_DE_ALERTA, PARAMETROS_DE_LAS_ALERTAS } from '@/server/alertas/definiciones';
import { db } from '@/server/db';
import { leerParametros } from '@/server/parametros';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { vigentesEn, type ContextoDeUsuario } from '@/server/permisos/contexto';
import {
  exigirPermiso,
  exigirPermisoNacional,
  tieneAlcanceNacional,
  tienePermiso,
  unidadesEnAlcance,
} from '@/server/permisos/verificar';

/**
 * Centro de alertas, notificaciones y reglas de alerta (T7.2: F.6, F.7, I.1 a I.4; RN-94 a RN-96;
 * docs/06-modulos-y-pantallas.md, módulo 8).
 *
 * - El centro de alertas muestra las de las unidades en el alcance de `alertas.ver` (RN-96).
 * - Las notificaciones son de cada persona: cada una ve solo las suyas, con `alertas.ver`.
 * - Las reglas valen para toda la institución: se ven y se editan con `alertas.configurar` nacional.
 * - Las preferencias de notificación son de cada persona, con `alertas.ver` (T7.3, O.14).
 */

const PERMISO_PARA_VER: ClaveDePermiso = 'alertas.ver';
const PERMISO_PARA_CONFIGURAR: ClaveDePermiso = 'alertas.configurar';
const PARAMETRO_DEL_RECORDATORIO = 'alerta.recordatorio_cada_dias';
const UN_DIA = 24 * 60 * 60 * 1000;

type Opcion = { valor: string; etiqueta: string };

const nombreDe = (registro: { codigo: string; nombre: string }) =>
  `${registro.codigo} · ${registro.nombre}`;

const esIdentificador = (id: string) => z.uuid().safeParse(id).success;

/** Los tipos que la plataforma evalúa hoy, en el orden de docs/05, sección 6. */
const TIPOS_DEFINIDOS = DEFINICIONES_DE_ALERTA.map(({ tipo }) => tipo);

export type EtiquetaDeSeveridad = { etiqueta: string; tono: TonoDeEstado };

function severidad(codigo: keyof typeof SEVERIDADES_DE_ALERTA): EtiquetaDeSeveridad {
  return { etiqueta: SEVERIDADES_DE_ALERTA[codigo], tono: TONO_DE_SEVERIDAD[codigo] };
}

// Centro de alertas

export const LISTADO_DE_ALERTAS = {
  ordenes: ['generada', 'severidad'],
  ordenPorDefecto: 'generada',
  direccionPorDefecto: 'desc',
  filtros: {
    tipo: Object.keys(TIPOS_DE_ALERTA),
    unidad: 'identificador',
    /** Tiempo desde que se generó (`ANTIGUEDADES_DE_ALERTA`). */
    antiguedad: Object.keys(ANTIGUEDADES_DE_ALERTA),
  },
} as const satisfies ConfiguracionDeListado<string, string>;

export type OrdenDeAlertas = (typeof LISTADO_DE_ALERTAS.ordenes)[number];
/** La búsqueda (`q`) es por el título, que nombra el registro, sin distinguir mayúsculas. */
export type ParametrosDeAlertas = ParametrosDeListado<
  OrdenDeAlertas,
  keyof typeof LISTADO_DE_ALERTAS.filtros
>;

export type FilaDeAlerta = {
  id: string;
  tipo: string;
  severidad: EtiquetaDeSeveridad;
  titulo: string;
  detalle: string;
  /** El registro que la origina (T7.2: «Cada alerta enlaza a su registro»). */
  enlace: string;
  unidad: string;
  responsable: string | null;
  generadaEn: Date;
  /** La generación o el último recordatorio (RN-93). */
  ultimoAvisoEn: Date;
  resueltaEn: Date | null;
};

/** Desde y hasta cuándo se generó una alerta de esa antigüedad. */
function generadaSegun(antiguedad: string, ahora: Date): Prisma.DateTimeFilter {
  const haceDias = (dias: number) => new Date(ahora.getTime() - dias * UN_DIA);
  switch (antiguedad) {
    case 'HOY':
      return { gte: inicioDelDiaDe(ahora) };
    case 'SEMANA':
      return { gte: haceDias(7) };
    case 'MAS_DE_7':
      return { lt: haceDias(7) };
    default:
      return { lt: haceDias(30) };
  }
}

function condicionDeAlertas(
  usuario: ContextoDeUsuario,
  estado: EstadoAlerta,
  parametros: ParametrosDeAlertas,
  ahora: Date,
): Prisma.AlertaWhereInput {
  const { busqueda, filtros } = parametros;
  return {
    AND: [
      { estado, unidad: unidadesEnAlcance(usuario, PERMISO_PARA_VER) },
      busqueda ? { titulo: { contains: busqueda, mode: 'insensitive' } } : {},
      filtros.tipo ? { tipo: filtros.tipo as TipoAlerta } : {},
      filtros.unidad ? { unidadId: filtros.unidad } : {},
      filtros.antiguedad ? { generadaEn: generadaSegun(filtros.antiguedad, ahora) } : {},
    ],
  };
}

function ordenDeAlertas(
  orden: OrdenDeAlertas,
  direccion: Prisma.SortOrder,
): Prisma.AlertaOrderByWithRelationInput[] {
  if (orden === 'severidad') {
    return [{ severidad: direccion }, { generadaEn: 'desc' }, { id: 'desc' }];
  }
  return [{ generadaEn: direccion }, { id: direccion }];
}

/**
 * Alertas activas o resueltas de las unidades en el alcance del usuario (RN-96), con búsqueda,
 * filtros por tipo, unidad y antigüedad, orden y paginación en el servidor.
 */
export async function listarAlertas(
  usuario: ContextoDeUsuario,
  estado: EstadoAlerta,
  parametros: ParametrosDeAlertas,
  ahora = new Date(),
): Promise<{ filas: FilaDeAlerta[]; total: number }> {
  exigirPermiso(usuario, PERMISO_PARA_VER);
  const where = condicionDeAlertas(usuario, estado, parametros, ahora);
  const [total, alertas] = await Promise.all([
    db.alerta.count({ where }),
    db.alerta.findMany({
      where,
      orderBy: ordenDeAlertas(parametros.orden, parametros.direccion),
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: {
        id: true,
        tipo: true,
        severidad: true,
        titulo: true,
        detalle: true,
        tarjetaId: true,
        generadaEn: true,
        ultimoRecordatorioEn: true,
        resueltaEn: true,
        unidad: { select: { codigo: true, nombre: true } },
        responsable: { select: { name: true } },
      },
    }),
  ]);
  return {
    total,
    filas: alertas.map((alerta) => ({
      id: alerta.id,
      tipo: TIPOS_DE_ALERTA[alerta.tipo].nombre,
      severidad: severidad(alerta.severidad),
      titulo: alerta.titulo,
      detalle: alerta.detalle,
      enlace: enlaceDeAlerta(alerta),
      unidad: nombreDe(alerta.unidad),
      responsable: alerta.responsable?.name ?? null,
      generadaEn: alerta.generadaEn,
      ultimoAvisoEn: alerta.ultimoRecordatorioEn ?? alerta.generadaEn,
      resueltaEn: alerta.resueltaEn,
    })),
  };
}

export type ContadorDeAlertas = {
  tipo: TipoAlerta;
  nombre: string;
  total: number;
  severidad: EtiquetaDeSeveridad;
};

/** Alertas activas del alcance del usuario, agrupadas por tipo, en el orden de docs/05. */
export async function contadoresDeAlertas(
  usuario: ContextoDeUsuario,
): Promise<ContadorDeAlertas[]> {
  exigirPermiso(usuario, PERMISO_PARA_VER);
  const grupos = await db.alerta.groupBy({
    by: ['tipo', 'severidad'],
    where: { estado: 'ACTIVA', unidad: unidadesEnAlcance(usuario, PERMISO_PARA_VER) },
    _count: { _all: true },
  });
  const porTipo = new Map<TipoAlerta, ContadorDeAlertas>();
  for (const grupo of grupos) {
    const actual = porTipo.get(grupo.tipo);
    porTipo.set(grupo.tipo, {
      tipo: grupo.tipo,
      nombre: TIPOS_DE_ALERTA[grupo.tipo].nombre,
      total: (actual?.total ?? 0) + grupo._count._all,
      severidad: severidad(grupo.severidad),
    });
  }
  return (Object.keys(TIPOS_DE_ALERTA) as TipoAlerta[]).flatMap((tipo) => {
    const contador = porTipo.get(tipo);
    return contador ? [contador] : [];
  });
}

/**
 * Opciones de los filtros del centro de alertas: los tipos que la plataforma evalúa y las unidades
 * del alcance que tienen alguna alerta.
 */
export async function opcionesDelCentroDeAlertas(
  usuario: ContextoDeUsuario,
): Promise<{ tipos: Opcion[]; unidades: Opcion[]; antiguedades: Opcion[] }> {
  exigirPermiso(usuario, PERMISO_PARA_VER);
  const unidades = await db.unidadOrganizacional.findMany({
    where: { AND: [unidadesEnAlcance(usuario, PERMISO_PARA_VER), { alertas: { some: {} } }] },
    orderBy: { codigo: 'asc' },
    select: { id: true, codigo: true, nombre: true },
  });
  return {
    tipos: TIPOS_DEFINIDOS.map((tipo) => ({ valor: tipo, etiqueta: TIPOS_DE_ALERTA[tipo].nombre })),
    unidades: unidades.map((unidad) => ({ valor: unidad.id, etiqueta: nombreDe(unidad) })),
    antiguedades: Object.entries(ANTIGUEDADES_DE_ALERTA).map(([valor, etiqueta]) => ({
      valor,
      etiqueta,
    })),
  };
}

// Notificaciones

export const LISTADO_DE_NOTIFICACIONES = {
  ordenes: ['creada'],
  ordenPorDefecto: 'creada',
  direccionPorDefecto: 'desc',
  filtros: { lectura: Object.keys(LECTURAS_DE_NOTIFICACION) },
} as const satisfies ConfiguracionDeListado<string, string>;

export type ParametrosDeNotificaciones = ParametrosDeListado<
  (typeof LISTADO_DE_NOTIFICACIONES.ordenes)[number],
  keyof typeof LISTADO_DE_NOTIFICACIONES.filtros
>;

export type FilaDeNotificacion = {
  id: string;
  titulo: string;
  cuerpo: string;
  url: string;
  creadaEn: Date;
  leidaEn: Date | null;
};

const DATOS_DE_NOTIFICACION = {
  id: true,
  titulo: true,
  cuerpo: true,
  url: true,
  creadaEn: true,
  leidaEn: true,
} as const satisfies Prisma.NotificacionSelect;

/** Las notificaciones del usuario, con las no leídas o las leídas, búsqueda y paginación. */
export async function listarNotificaciones(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeNotificaciones,
): Promise<{ filas: FilaDeNotificacion[]; total: number; noLeidas: number }> {
  exigirPermiso(usuario, PERMISO_PARA_VER);
  const { busqueda, filtros } = parametros;
  const where: Prisma.NotificacionWhereInput = {
    AND: [
      { usuarioId: usuario.id },
      busqueda ? { titulo: { contains: busqueda, mode: 'insensitive' } } : {},
      filtros.lectura === 'NO_LEIDAS' ? { leidaEn: null } : {},
      filtros.lectura === 'LEIDAS' ? { leidaEn: { not: null } } : {},
    ],
  };
  const [total, noLeidas, filas] = await Promise.all([
    db.notificacion.count({ where }),
    db.notificacion.count({ where: { usuarioId: usuario.id, leidaEn: null } }),
    db.notificacion.findMany({
      where,
      orderBy: [{ creadaEn: parametros.direccion }, { id: parametros.direccion }],
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: DATOS_DE_NOTIFICACION,
    }),
  ]);
  return { filas, total, noLeidas };
}

/** Notificaciones que muestra la campana de la barra superior. */
const EN_LA_CAMPANA = 6;

/**
 * Lo que muestra la campana: cuántas notificaciones no ha leído el usuario y las últimas. Sin
 * `alertas.ver`, null: la barra superior no muestra la campana.
 */
export async function resumenDeNotificaciones(
  usuario: ContextoDeUsuario,
): Promise<ResumenDeLaCampana | null> {
  if (!tienePermiso(usuario, PERMISO_PARA_VER)) return null;
  const [noLeidas, ultimas] = await Promise.all([
    db.notificacion.count({ where: { usuarioId: usuario.id, leidaEn: null } }),
    db.notificacion.findMany({
      where: { usuarioId: usuario.id },
      orderBy: [{ creadaEn: 'desc' }, { id: 'desc' }],
      take: EN_LA_CAMPANA,
      select: DATOS_DE_NOTIFICACION,
    }),
  ]);
  return {
    noLeidas,
    ultimas: ultimas.map(({ creadaEn, leidaEn, ...notificacion }) => ({
      ...notificacion,
      creadaEn: creadaEn.toISOString(),
      leida: leidaEn !== null,
    })),
  };
}

// Reglas de alerta

export type FilaDeReglaDeAlerta = {
  id: string;
  tipo: TipoAlerta;
  nombre: string;
  descripcion: string;
  severidad: EtiquetaDeSeveridad;
  activa: boolean;
  /** «Plataforma y correo», «Plataforma», «Correo» o «Ninguno». */
  canales: string;
  /** El responsable, si la regla avisa al responsable, y los roles destinatarios. */
  destinatarios: string[];
  /** Umbral en días, como se muestra, o null si el tipo no tiene uno. */
  umbral: string | null;
  rolIds: string[];
};

export type DetalleDeReglaDeAlerta = FilaDeReglaDeAlerta & {
  version: number;
  canalPlataforma: boolean;
  canalCorreo: boolean;
  alResponsable: boolean;
  /** Si el administrador puede desactivarla. La de la bitácora alterada no. */
  seDesactiva: boolean;
  /** Parámetro del umbral, para cambiarlo en su ficha. */
  parametroDelUmbral: { id: string; nombre: string } | null;
  actualizadoPor: string | null;
  actualizadoEn: Date | null;
};

const DATOS_DE_LA_REGLA = {
  id: true,
  tipo: true,
  activa: true,
  canalPlataforma: true,
  canalCorreo: true,
  alResponsable: true,
  version: true,
  actualizadoEn: true,
} as const satisfies Prisma.ReglaAlertaSelect;

type ReglaLeida = Prisma.ReglaAlertaGetPayload<{ select: typeof DATOS_DE_LA_REGLA }>;

function textoDeLosCanales(regla: { canalPlataforma: boolean; canalCorreo: boolean }): string {
  if (regla.canalPlataforma && regla.canalCorreo) return 'Plataforma y correo';
  if (regla.canalPlataforma) return 'Plataforma';
  if (regla.canalCorreo) return 'Correo';
  return 'Ninguno';
}

const textoDeDias = (dias: number) => (dias === 1 ? '1 día' : `${dias} días`);

type UmbralDeRegla = { valor: string; parametro: { id: string; nombre: string } | null };

/** Los umbrales vigentes de los tipos que tienen uno, con el parámetro de cada uno. */
async function umbrales(): Promise<Map<TipoAlerta, UmbralDeRegla>> {
  const [valores, parametros] = await Promise.all([
    leerParametros(PARAMETROS_DE_LAS_ALERTAS),
    db.parametro.findMany({
      where: { clave: { in: [...PARAMETROS_DE_LAS_ALERTAS] } },
      select: { id: true, clave: true, nombre: true },
    }),
  ]);
  const parametroDe = new Map(parametros.map(({ clave, ...parametro }) => [clave, parametro]));
  return new Map(
    DEFINICIONES_DE_ALERTA.flatMap(({ tipo, umbral }): [TipoAlerta, UmbralDeRegla][] =>
      umbral
        ? [
            [
              tipo,
              { valor: textoDeDias(valores[umbral]), parametro: parametroDe.get(umbral) ?? null },
            ],
          ]
        : [],
    ),
  );
}

async function filasDeReglas(reglas: ReglaLeida[]): Promise<FilaDeReglaDeAlerta[]> {
  const [roles, umbralDe] = await Promise.all([
    db.reglaAlertaRol.findMany({
      where: { reglaId: { in: reglas.map(({ id }) => id) } },
      select: { reglaId: true, rol: { select: { id: true, nombre: true } } },
      orderBy: { rol: { nombre: 'asc' } },
    }),
    umbrales(),
  ]);
  return reglas.flatMap((regla) => {
    const definicion = DEFINICIONES_DE_ALERTA.find(({ tipo }) => tipo === regla.tipo);
    if (!definicion) return [];
    const suyos = roles.filter(({ reglaId }) => reglaId === regla.id).map(({ rol }) => rol);
    return [
      {
        id: regla.id,
        tipo: regla.tipo,
        nombre: TIPOS_DE_ALERTA[regla.tipo].nombre,
        descripcion: TIPOS_DE_ALERTA[regla.tipo].descripcion,
        severidad: severidad(definicion.severidad),
        activa: regla.activa,
        canales: textoDeLosCanales(regla),
        destinatarios: [
          ...(regla.alResponsable ? ['Responsable'] : []),
          ...suyos.map(({ nombre }) => nombre),
        ],
        umbral: umbralDe.get(regla.tipo)?.valor ?? null,
        rolIds: suyos.map(({ id }) => id),
      },
    ];
  });
}

/**
 * Las reglas de los tipos que evalúa la plataforma, en el orden de docs/05, y cada cuántos días se
 * recuerdan las alertas activas (RN-93, RN-95).
 */
export async function listarReglasDeAlerta(usuario: ContextoDeUsuario): Promise<{
  reglas: FilaDeReglaDeAlerta[];
  recordatorio: { valor: string; parametroId: string | null };
}> {
  exigirPermisoNacional(usuario, PERMISO_PARA_CONFIGURAR);
  const [reglas, valores, parametro] = await Promise.all([
    db.reglaAlerta.findMany({
      where: { tipo: { in: TIPOS_DEFINIDOS } },
      select: DATOS_DE_LA_REGLA,
    }),
    leerParametros([PARAMETRO_DEL_RECORDATORIO]),
    db.parametro.findUnique({
      where: { clave: PARAMETRO_DEL_RECORDATORIO },
      select: { id: true },
    }),
  ]);
  const orden = (tipo: TipoAlerta) => TIPOS_DEFINIDOS.indexOf(tipo);
  return {
    reglas: await filasDeReglas(reglas.sort((a, b) => orden(a.tipo) - orden(b.tipo))),
    recordatorio: {
      valor: textoDeDias(valores[PARAMETRO_DEL_RECORDATORIO]),
      parametroId: parametro?.id ?? null,
    },
  };
}

/** Una regla de alerta, o null si no existe o el usuario no configura las alertas. */
export async function obtenerReglaDeAlerta(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<DetalleDeReglaDeAlerta | null> {
  if (!tieneAlcanceNacional(usuario, PERMISO_PARA_CONFIGURAR) || !esIdentificador(id)) return null;
  const regla = await db.reglaAlerta.findUnique({
    where: { id },
    select: { ...DATOS_DE_LA_REGLA, actualizadoPor: { select: { name: true } } },
  });
  const definicion = DEFINICIONES_DE_ALERTA.find(({ tipo }) => tipo === regla?.tipo);
  if (!regla || !definicion) return null;
  const [[fila], umbralDe] = await Promise.all([filasDeReglas([regla]), umbrales()]);
  if (!fila) return null;
  return {
    ...fila,
    version: regla.version,
    canalPlataforma: regla.canalPlataforma,
    canalCorreo: regla.canalCorreo,
    alResponsable: regla.alResponsable,
    seDesactiva: definicion.seDesactiva,
    parametroDelUmbral: umbralDe.get(regla.tipo)?.parametro ?? null,
    actualizadoPor: regla.actualizadoPor?.name ?? null,
    actualizadoEn: regla.actualizadoEn,
  };
}

/**
 * Roles que se pueden elegir como destinatarios: los activos que dan `alertas.ver`. Un rol sin ese
 * permiso no recibiría avisos (RN-94).
 */
export async function rolesParaDestinatarios(usuario: ContextoDeUsuario): Promise<Opcion[]> {
  exigirPermisoNacional(usuario, PERMISO_PARA_CONFIGURAR);
  const roles = await db.rol.findMany({
    where: { activo: true, permisos: { some: { permiso: { clave: PERMISO_PARA_VER } } } },
    orderBy: { nombre: 'asc' },
    select: { id: true, nombre: true },
  });
  return roles.map(({ id, nombre }) => ({ valor: id, etiqueta: nombre }));
}

// Preferencias de notificación (T7.3, O.14)

/** La preferencia de la persona para un tipo de alerta, con lo que su regla dice del tipo. */
export type PreferenciaDelTipo = PreferenciaDeNotificacion & {
  tipo: TipoAlerta;
  nombre: string;
  descripcion: string;
  /** Si la persona la eligió; si no, rige la inicial. */
  guardada: boolean;
  /** La regla del tipo (RN-95): si se genera y por qué canales avisa. */
  regla: { activa: boolean; canalPlataforma: boolean; canalCorreo: boolean };
  /** «Bitácora alterada» siempre llega en la plataforma: es un control de seguridad. */
  plataformaObligatoria: boolean;
};

/**
 * Las preferencias de notificación del usuario, por tipo de alerta, en el orden de docs/05, sección
 * 6. Muestra los tipos que le pueden llegar: los que avisan al responsable del registro y los que
 * tienen como destinatario uno de sus roles vigentes y activos. También los que ya eligió, aunque hoy
 * no le lleguen.
 */
export async function preferenciasDeNotificacion(
  usuario: ContextoDeUsuario,
): Promise<PreferenciaDelTipo[]> {
  exigirPermiso(usuario, PERMISO_PARA_VER);
  const [reglas, roles, guardadas] = await Promise.all([
    db.reglaAlerta.findMany({
      select: {
        tipo: true,
        activa: true,
        canalPlataforma: true,
        canalCorreo: true,
        alResponsable: true,
        roles: { select: { rolId: true } },
      },
    }),
    db.usuarioRol.findMany({
      where: { usuarioId: usuario.id, rol: { activo: true }, ...vigentesEn(new Date()) },
      select: { rolId: true },
    }),
    db.preferenciaNotificacion.findMany({
      where: { usuarioId: usuario.id },
      select: { tipoAlerta: true, plataforma: true, correo: true, modoCorreo: true },
    }),
  ]);
  const reglaDe = new Map(reglas.map((regla) => [regla.tipo, regla]));
  const misRoles = new Set(roles.map(({ rolId }) => rolId));
  const guardadaDe = new Map(
    guardadas.map(({ tipoAlerta, ...preferencia }) => [tipoAlerta, preferencia]),
  );

  return TIPOS_DEFINIDOS.flatMap((tipo): PreferenciaDelTipo[] => {
    const regla = reglaDe.get(tipo);
    if (!regla) return [];
    const guardada = guardadaDe.get(tipo);
    const leLlega = regla.alResponsable || regla.roles.some(({ rolId }) => misRoles.has(rolId));
    if (!leLlega && !guardada) return [];
    return [
      {
        tipo,
        nombre: TIPOS_DE_ALERTA[tipo].nombre,
        descripcion: TIPOS_DE_ALERTA[tipo].descripcion,
        ...(guardada ?? PREFERENCIA_INICIAL),
        guardada: guardada !== undefined,
        regla: {
          activa: regla.activa,
          canalPlataforma: regla.canalPlataforma,
          canalCorreo: regla.canalCorreo,
        },
        plataformaObligatoria: tipo === SIEMPRE_EN_LA_PLATAFORMA,
      },
    ];
  });
}

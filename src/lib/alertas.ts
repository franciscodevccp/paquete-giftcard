import { z } from 'zod';

import type { TonoDeEstado } from './estados';

/**
 * Nombres visibles de las alertas (F.6, F.7, I.1 a I.4; docs/05-reglas-de-negocio.md, sección 6).
 * La base guarda códigos (`PLAZO_VENCIDO`); la pantalla, las notificaciones y los correos muestran
 * estas palabras, las de las bases.
 */

export const TIPOS_DE_ALERTA = {
  RENDICION_PENDIENTE: {
    nombre: 'Rendición pendiente',
    descripcion: 'Tarjeta entregada sin rendición enviada después de los días del parámetro.',
  },
  PLAZO_POR_VENCER: {
    nombre: 'Plazo por vencer',
    descripcion: 'Faltan pocos días para la fecha límite de rendición.',
  },
  PLAZO_VENCIDO: {
    nombre: 'Plazo vencido',
    descripcion: 'Pasó la fecha límite de rendición sin rendición final enviada.',
  },
  SALDO_POR_RECUPERAR: {
    nombre: 'Saldo por recuperar',
    descripcion: 'Saldo no utilizado sin reintegrar o gasto rechazado sin devolver.',
  },
  SALDO_PENDIENTE_DEVOLUCION: {
    nombre: 'Saldo pendiente de devolución',
    descripcion: 'Gasto rechazado cuyo monto no se ha devuelto.',
  },
  OBSERVACION_SIN_SUBSANAR: {
    nombre: 'Observación sin subsanar',
    descripcion: 'Rendición observada que no se ha corregido.',
  },
  TARJETA_POR_VENCER: {
    nombre: 'Tarjeta por vencer',
    descripcion: 'Tarjeta con saldo cuyo vencimiento está cerca.',
  },
  REVISION_PENDIENTE: {
    nombre: 'Revisión pendiente',
    descripcion: 'Rendición que lleva varios días en un mismo nivel de revisión.',
  },
  BITACORA_ALTERADA: {
    nombre: 'Bitácora alterada',
    descripcion: 'La verificación diaria encontró alterada la cadena de huellas de la bitácora.',
  },
} as const satisfies Record<string, { nombre: string; descripcion: string }>;

export type TipoDeAlerta = keyof typeof TIPOS_DE_ALERTA;

export const SEVERIDADES_DE_ALERTA = {
  INFORMATIVA: 'Informativa',
  ADVERTENCIA: 'Advertencia',
  CRITICA: 'Crítica',
} as const satisfies Record<string, string>;

export const ESTADOS_DE_ALERTA = {
  ACTIVA: 'Activa',
  RESUELTA: 'Resuelta',
} as const satisfies Record<string, string>;

/** Prefijo del título de la notificación que recuerda una alerta activa (RN-93). */
export const PREFIJO_DEL_RECORDATORIO = 'Recordatorio: ';

/**
 * Dirección del registro que origina una alerta: cada alerta enlaza a su registro (T7.2). La página
 * de destino comprueba su propio permiso y su alcance.
 */
export function enlaceDeAlerta(alerta: { tipo: TipoDeAlerta; tarjetaId: string | null }): string {
  if (alerta.tipo === 'BITACORA_ALTERADA') return '/auditoria';
  return alerta.tarjetaId ? `/tarjetas/${alerta.tarjetaId}` : '/alertas';
}

/** Color de la etiqueta de cada severidad: texto y color, nunca solo color (docs/06, regla 5). */
export const TONO_DE_SEVERIDAD = {
  INFORMATIVA: 'informacion',
  ADVERTENCIA: 'advertencia',
  CRITICA: 'peligro',
} as const satisfies Record<keyof typeof SEVERIDADES_DE_ALERTA, TonoDeEstado>;

/** Filtro «Antigüedad» del centro de alertas (T7.2): el tiempo desde que se generó. */
export const ANTIGUEDADES_DE_ALERTA = {
  HOY: 'Generadas hoy',
  SEMANA: 'Últimos 7 días',
  MAS_DE_7: 'Más de 7 días',
  MAS_DE_30: 'Más de 30 días',
} as const satisfies Record<string, string>;

/** Filtro «Estado» de «Mis notificaciones» (T7.2). */
export const LECTURAS_DE_NOTIFICACION = {
  NO_LEIDAS: 'No leídas',
  LEIDAS: 'Leídas',
} as const satisfies Record<string, string>;

/** Una notificación como la muestran la campana y `GET /api/notificaciones` (T7.2). */
export type NotificacionDeLaCampana = {
  id: string;
  titulo: string;
  cuerpo: string;
  url: string;
  /** Fecha de creación en formato ISO 8601. */
  creadaEn: string;
  leida: boolean;
};

/** Lo que muestra la campana: cuántas notificaciones no se han leído y las últimas. */
export type ResumenDeLaCampana = { noLeidas: number; ultimas: NotificacionDeLaCampana[] };

/** Validación de la respuesta de `GET /api/notificaciones` en el navegador. */
export const esquemaDelResumenDeLaCampana = z.object({
  noLeidas: z.number().int().min(0),
  ultimas: z.array(
    z.object({
      id: z.string(),
      titulo: z.string(),
      cuerpo: z.string(),
      url: z.string(),
      creadaEn: z.string(),
      leida: z.boolean(),
    }),
  ),
});

/** Roles destinatarios que se pueden elegir en una regla. */
const MAXIMO_DE_ROLES = 50;

/**
 * Edición de una regla de alerta (RN-95): si está activa, sus canales, si avisa al responsable y sus
 * roles destinatarios. Los umbrales son parámetros y se cambian con `editarParametro`.
 */
export const esquemaDeReglaDeAlerta = z.object({
  id: z.uuid(),
  version: z.number().int().min(0),
  activa: z.boolean(),
  canalPlataforma: z.boolean(),
  canalCorreo: z.boolean(),
  alResponsable: z.boolean(),
  roles: z
    .array(z.uuid('Elija roles de la lista.'))
    .max(MAXIMO_DE_ROLES, `Elija hasta ${MAXIMO_DE_ROLES} roles.`),
});
export type EdicionDeReglaDeAlerta = z.output<typeof esquemaDeReglaDeAlerta>;

export const esquemaDeNotificacion = z.object({ notificacionId: z.uuid() });

/** Acciones que no reciben datos, como «Marcar todas como leídas». */
export const esquemaSinDatos = z.object({});

// Correo de las alertas (T7.3, O.14).

export type ModoDeCorreo = 'INMEDIATO' | 'RESUMEN_DIARIO';

export const MODOS_DE_CORREO = {
  INMEDIATO: 'Al momento',
  RESUMEN_DIARIO: 'Resumen diario, a las 08:00',
} as const satisfies Record<ModoDeCorreo, string>;

/** Preferencia de una persona para un tipo de alerta (O.14). */
export type PreferenciaDeNotificacion = {
  /** Notificación en la campana y en «Mis notificaciones». */
  plataforma: boolean;
  correo: boolean;
  modoCorreo: ModoDeCorreo;
};

/** La preferencia de quien no eligió otra: en la plataforma y por correo, al momento. */
export const PREFERENCIA_INICIAL: PreferenciaDeNotificacion = {
  plataforma: true,
  correo: true,
  modoCorreo: 'INMEDIATO',
};

/** Tipo de alerta que siempre llega en la plataforma: es un control de seguridad. */
export const SIEMPRE_EN_LA_PLATAFORMA: TipoDeAlerta = 'BITACORA_ALTERADA';

const TIPOS = Object.keys(TIPOS_DE_ALERTA) as [TipoDeAlerta, ...TipoDeAlerta[]];

export const esquemaDePreferencias = z.object({
  preferencias: z
    .array(
      z.object({
        tipo: z.enum(TIPOS, 'Elija un tipo de alerta de la lista.'),
        plataforma: z.boolean(),
        correo: z.boolean(),
        modoCorreo: z.enum(['INMEDIATO', 'RESUMEN_DIARIO'], 'Elija cuándo recibe el correo.'),
      }),
    )
    .min(1, 'Elija al menos un tipo de alerta.')
    .max(TIPOS.length, 'Hay más tipos de alerta de los que existen.')
    .refine(
      (preferencias) => new Set(preferencias.map(({ tipo }) => tipo)).size === preferencias.length,
      'Cada tipo de alerta va una sola vez.',
    ),
});

export type EdicionDePreferencias = z.output<typeof esquemaDePreferencias>;

/** Texto breve de una preferencia, para la bitácora. */
export function textoDeLaPreferencia({
  plataforma,
  correo,
  modoCorreo,
}: PreferenciaDeNotificacion): string {
  const canales = [
    ...(plataforma ? ['en la plataforma'] : []),
    ...(correo ? [`por correo (${MODOS_DE_CORREO[modoCorreo].toLowerCase()})`] : []),
  ];
  return canales.length === 0 ? 'no la recibe' : canales.join(' y ');
}

export type EstadoDeCorreo = 'EN_COLA' | 'ENVIADO' | 'ERROR' | 'BLOQUEADO_DEMO';

export const ESTADOS_DE_CORREO = {
  EN_COLA: { etiqueta: 'En cola', tono: 'informacion' },
  ENVIADO: { etiqueta: 'Enviado', tono: 'exito' },
  ERROR: { etiqueta: 'Error', tono: 'peligro' },
  BLOQUEADO_DEMO: { etiqueta: 'Bloqueado en la DEMO', tono: 'advertencia' },
} as const satisfies Record<EstadoDeCorreo, { etiqueta: string; tono: TonoDeEstado }>;

export type PlantillaDeCorreo =
  'ALERTA' | 'RESUMEN_DIARIO' | 'ALERTA_DE_PRUEBA' | 'RECUPERACION_DE_ACCESO' | 'CAMBIO_DE_TICKET';

export const PLANTILLAS_DE_CORREO = {
  ALERTA: 'Alerta',
  RESUMEN_DIARIO: 'Resumen diario de alertas',
  ALERTA_DE_PRUEBA: 'Alerta de prueba',
  RECUPERACION_DE_ACCESO: 'Recuperación de acceso',
  CAMBIO_DE_TICKET: 'Cambio de ticket',
} as const satisfies Record<PlantillaDeCorreo, string>;

export const esquemaDeAlertaDePrueba = z.object({
  para: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email('Escriba un correo válido, como nombre@institucion.cl.').max(320)),
});

export type AlertaDePrueba = z.output<typeof esquemaDeAlertaDePrueba>;

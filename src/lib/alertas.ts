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

import { z } from 'zod';

import { LARGO_MAXIMO_DE_MOTIVO, validarMotivo } from './validaciones';

/**
 * Estados de la tarjeta (C.8, C.9, L.4; docs/05-reglas-de-negocio.md, secciones 1.1 y 1.2): las
 * reglas de las transiciones, sin base de datos, y los esquemas que comparten los diálogos de la
 * ficha y las acciones. La tabla de transiciones vive en `TransicionConfig`; sus valores iniciales
 * están en src/server/configuracion/estados.ts.
 */

/** Estados desde los que no sale ninguna transición (RN-13). */
export const ESTADOS_FINALES: readonly string[] = ['ANULADA', 'CERRADA'];

/** Código del motivo «Otro» en los catálogos de motivos: con él, el detalle es obligatorio. */
export const CODIGO_DEL_MOTIVO_OTRO = 'OTRO';

/** Una transición como la guarda `TransicionConfig`. */
export type ReglaDeTransicion = {
  regla: string;
  desde: string;
  hacia: string;
  accion: string;
  permisoClave: string | null;
  automatica: boolean;
  activa: boolean;
};

/** Quién pide el cambio: una persona, con una acción, o la plataforma, con una tarea o un proceso. */
export type OrigenDelCambio = 'PERSONA' | 'PLATAFORMA';

export type RechazoDeTransicion =
  /** La tarjeta está en un estado final (RN-13). */
  | 'ESTADO_FINAL'
  /** La tarjeta ya está en ese estado. */
  | 'MISMO_ESTADO'
  /** La tabla no tiene una transición entre esos estados. */
  | 'SIN_TRANSICION'
  /** La transición la hace la plataforma y la pidió una persona, o al revés. */
  | 'OTRO_ORIGEN'
  /** La administración deshabilitó la transición. */
  | 'DESHABILITADA';

export type ResultadoDeTransicion =
  | { permitida: true; transicion: ReglaDeTransicion }
  | { permitida: false; rechazo: RechazoDeTransicion };

/**
 * Busca en la tabla la transición de `desde` a `hacia` (docs/05, sección 1.2). Una persona solo hace
 * transiciones manuales habilitadas; la plataforma, solo las automáticas, que siempre están
 * habilitadas. Una transición que no está en la tabla se rechaza, aunque la interfaz no la ofrezca.
 */
export function buscarTransicion(
  reglas: readonly ReglaDeTransicion[],
  desde: string,
  hacia: string,
  origen: OrigenDelCambio,
): ResultadoDeTransicion {
  if (ESTADOS_FINALES.includes(desde)) return { permitida: false, rechazo: 'ESTADO_FINAL' };
  if (desde === hacia) return { permitida: false, rechazo: 'MISMO_ESTADO' };
  const transicion = reglas.find((regla) => regla.desde === desde && regla.hacia === hacia);
  if (!transicion) return { permitida: false, rechazo: 'SIN_TRANSICION' };
  if (transicion.automatica !== (origen === 'PLATAFORMA')) {
    return { permitida: false, rechazo: 'OTRO_ORIGEN' };
  }
  if (!transicion.automatica && !transicion.activa) {
    return { permitida: false, rechazo: 'DESHABILITADA' };
  }
  return { permitida: true, transicion };
}

/** Nombre visible de cada tipo de movimiento (C.9; docs/04-modelo-de-datos.md, «MovimientoTarjeta»). */
export const TIPOS_DE_MOVIMIENTO: Record<string, string> = {
  REGISTRO: 'Registro',
  CAMBIO_ESTADO: 'Cambio de estado',
  CAMBIO_SUBESTADO: 'Cambio de subestado',
  TRASPASO_CUSTODIA: 'Traspaso de custodia',
  ASIGNACION: 'Asignación',
  ENTREGA: 'Entrega',
  RECEPCION: 'Recepción',
  ANULACION_ASIGNACION: 'Anulación de la asignación',
  GASTO: 'Gasto',
  RENDICION_ENVIADA: 'Rendición enviada',
  RENDICION_RESUELTA: 'Rendición resuelta',
  REINTEGRO: 'Reintegro',
  DEVOLUCION: 'Devolución de fondos',
  REEMISION: 'Reemisión',
  AJUSTE_MONTO: 'Ajuste de monto',
  VENCIMIENTO: 'Vencimiento',
  CIERRE: 'Cierre definitivo',
};

const tarjetaId = z.uuid('Falta la tarjeta.');

const version = z.number().int().min(0);

/** Subestado opcional, del estado con que queda la tarjeta: vacío es «sin subestado». */
const subestadoId = z.union([z.literal(''), z.uuid('Elija el subestado de la lista.')]);

/** Detalle del motivo elegido. Es obligatorio si el motivo es «Otro»: lo revisa el servidor. */
export const detalleDelMotivo = z
  .string()
  .trim()
  .max(
    LARGO_MAXIMO_DE_MOTIVO,
    `El detalle puede tener hasta ${LARGO_MAXIMO_DE_MOTIVO} caracteres.`,
  );

/** Motivo escrito, obligatorio: de 10 a 500 caracteres (supuesto de T2.2). */
export const motivoEscrito = z
  .string()
  .trim()
  .superRefine((texto, contexto) => {
    const problema = validarMotivo(texto);
    if (problema) contexto.addIssue({ code: 'custom', message: problema });
  });

/** Bloquear (RN-04): motivo del catálogo «Motivos de bloqueo». */
export const esquemaDeBloqueo = z.object({
  tarjetaId,
  version,
  motivoId: z.uuid('Elija el motivo del bloqueo.'),
  detalle: detalleDelMotivo,
  subestadoId,
});

/** Anular (RN-03, RN-06): motivo del catálogo «Motivos de anulación». */
export const esquemaDeAnulacion = z.object({
  tarjetaId,
  version,
  motivoId: z.uuid('Elija el motivo de la anulación.'),
  detalle: detalleDelMotivo,
  subestadoId,
});

/** Desbloquear (RN-05): motivo escrito. */
export const esquemaDeDesbloqueo = z.object({
  tarjetaId,
  version,
  detalle: motivoEscrito,
  subestadoId,
});

/** «Cambiar subestado» sin cambiar el estado: motivo escrito. */
export const esquemaDeCambioDeSubestado = z.object({
  tarjetaId,
  version,
  subestadoId,
  detalle: motivoEscrito,
});

export type Bloqueo = z.output<typeof esquemaDeBloqueo>;
export type Anulacion = z.output<typeof esquemaDeAnulacion>;
export type Desbloqueo = z.output<typeof esquemaDeDesbloqueo>;
export type CambioDeSubestado = z.output<typeof esquemaDeCambioDeSubestado>;

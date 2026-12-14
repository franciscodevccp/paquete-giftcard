import { z } from 'zod';

import type { EstadoTarjeta, Prisma, SeveridadAlerta, TipoAlerta } from '@/generated/prisma/client';
import { formatearFechaCalendario, formatearFecha } from '@/lib/formato';
import { saldoDisponible } from '@/lib/saldos';
import type { ClienteDeTransaccion } from '@/server/acciones/cliente';
import type { ValoresDe } from '@/server/parametros';
import { TAREA_DE_VERIFICACION_DE_LA_CADENA } from '@/server/trabajos/verificar-cadena';

/**
 * Definición de cada tipo de alerta (F.6, F.7, I.1 a I.4; docs/05-reglas-de-negocio.md, sección 6):
 * cuándo se cumple su condición, con qué severidad y a quién avisa al crearse su regla. El motor
 * (`motor.ts`) evalúa solo los tipos definidos aquí. Los que dependen de la revisión, de las
 * observaciones y de los reintegros (revisión pendiente, observación sin subsanar, saldo por recuperar
 * y saldo pendiente de devolución) se definen con T5.2, T5.3 y T6.2, cuando sus modelos existan.
 */

/** Parámetros que leen las definiciones: los umbrales en días (docs/05, sección 11). */
export const PARAMETROS_DE_LAS_ALERTAS = [
  'alerta.rendicion_pendiente_dias',
  'rendicion.aviso_anticipacion_dias',
  'tarjeta.aviso_vencimiento_dias',
  'alerta.recordatorio_cada_dias',
] as const;

export type ParametrosDeLasAlertas = ValoresDe<typeof PARAMETROS_DE_LAS_ALERTAS>;

export type ContextoDeEvaluacion = {
  tx: ClienteDeTransaccion;
  ahora: Date;
  /** Hoy en Chile, a medianoche UTC: así se compara con las columnas de fecha sin hora. */
  hoy: Date;
  parametros: ParametrosDeLasAlertas;
};

/** Un caso que hoy cumple la condición de un tipo de alerta. */
export type CondicionDeAlerta = {
  /** Identifica el caso: una sola alerta activa por clave (RN-91). Empieza con el tipo. */
  clave: string;
  /** Unidad del registro que la origina: define quién ve la alerta (RN-96). */
  unidadId: string;
  tarjetaId: string | null;
  /** Persona a cargo del registro, si tiene una. */
  responsableId: string | null;
  titulo: string;
  detalle: string;
};

export type DefinicionDeAlerta = {
  tipo: TipoAlerta;
  severidad: SeveridadAlerta;
  /** Si el administrador puede desactivar su regla. La de la bitácora alterada no (`CHECK`). */
  seDesactiva: boolean;
  /** Parámetro con su umbral en días, si tiene uno: se muestra y se cambia en su regla (T7.2). */
  umbral: (typeof PARAMETROS_DE_LAS_ALERTAS)[number] | null;
  /** Valores con que se crea la regla: si avisa al responsable y a qué roles (por su nombre). */
  reglaInicial: { alResponsable: boolean; roles: readonly string[] };
  evaluar: (contexto: ContextoDeEvaluacion) => Promise<CondicionDeAlerta[]>;
};

const UN_DIA = 24 * 60 * 60 * 1000;

/** Suma días a una fecha sin hora (medianoche UTC). */
function sumarDias(fecha: Date, dias: number): Date {
  return new Date(fecha.getTime() + dias * UN_DIA);
}

/** Día de una fecha sin hora como «aaaa-mm-dd», para la clave. */
function textoDelDia(fecha: Date): string {
  return fecha.toISOString().slice(0, 10);
}

const ENCARGADO_REGIONAL = 'Encargado regional';

/**
 * Estados de una tarjeta entregada cuya rendición sigue pendiente: la que se bloqueó o venció después
 * de la entrega también se rinde. La entrega (T3.3) pone la persona, la fecha de entrega y la fecha
 * límite, y la anulación de la asignación las quita.
 */
const ESTADOS_CON_RENDICION_PENDIENTE: EstadoTarjeta[] = ['ASIGNADA', 'BLOQUEADA', 'VENCIDA'];

type TarjetaEntregada = {
  id: string;
  identificador: string;
  unidadCustodiaId: string;
  responsableCustodiaId: string;
  fechaEntrega: Date;
  fechaLimiteRendicion: Date;
};

/**
 * Una rendición enviada (T4.4): la que tiene fecha de envío, también si después se observa, se acepta
 * o se rechaza. Un borrador no cuenta.
 */
const ENVIADA: Prisma.RendicionWhereInput = { enviadaEn: { not: null } };

/** La rendición final enviada (RN-44, S-06): después, la tarjeta no admite otra rendición. */
const FINAL_ENVIADA: Prisma.RendicionWhereInput = { tipo: 'FINAL', enviadaEn: { not: null } };

/**
 * Tarjetas entregadas con la rendición pendiente que además cumplen `condicion`. Cada tipo agrega la
 * suya sobre las rendiciones: «Rendición pendiente» excluye las tarjetas con una rendición enviada, y
 * los dos plazos, las que tienen la rendición final enviada.
 *
 * Una tarjeta con una rendición enviada no se desasigna (RN-33), así que sus rendiciones son las de
 * su entrega vigente. Si T6.2 o T6.3 la vuelven a entregar, estas condiciones deben mirar solo las
 * rendiciones de esa entrega.
 */
async function tarjetasEntregadas(
  tx: ClienteDeTransaccion,
  condicion: Prisma.TarjetaWhereInput,
): Promise<TarjetaEntregada[]> {
  const filas = await tx.tarjeta.findMany({
    where: {
      AND: [
        {
          estado: { in: ESTADOS_CON_RENDICION_PENDIENTE },
          responsableCustodiaId: { not: null },
          fechaEntrega: { not: null },
          fechaLimiteRendicion: { not: null },
        },
        condicion,
      ],
    },
    select: {
      id: true,
      identificador: true,
      unidadCustodiaId: true,
      responsableCustodiaId: true,
      fechaEntrega: true,
      fechaLimiteRendicion: true,
    },
    orderBy: { id: 'asc' },
  });
  return filas.flatMap(({ responsableCustodiaId, fechaEntrega, fechaLimiteRendicion, ...fila }) =>
    responsableCustodiaId && fechaEntrega && fechaLimiteRendicion
      ? [{ ...fila, responsableCustodiaId, fechaEntrega, fechaLimiteRendicion }]
      : [],
  );
}

/**
 * Clave de una alerta de tarjeta: el tipo, la tarjeta, la unidad que la custodia, la persona a cargo y
 * la fecha que la define. Si la tarjeta cambia de unidad o de persona, el caso es otro: la alerta
 * anterior se resuelve y la nueva avisa a quienes ahora están a cargo.
 */
function claveDeTarjeta(
  tipo: TipoAlerta,
  tarjeta: { id: string; unidadCustodiaId: string; responsableCustodiaId: string | null },
  fecha: Date,
): string {
  return [
    tipo,
    tarjeta.id,
    tarjeta.unidadCustodiaId,
    tarjeta.responsableCustodiaId ?? '-',
    textoDelDia(fecha),
  ].join(':');
}

/**
 * Rendición pendiente (F.6, I.1): entregada hace más de N días sin rendición enviada. Se resuelve sola
 * al enviar una, aunque sea parcial.
 */
const rendicionPendiente: DefinicionDeAlerta = {
  tipo: 'RENDICION_PENDIENTE',
  severidad: 'ADVERTENCIA',
  seDesactiva: true,
  umbral: 'alerta.rendicion_pendiente_dias',
  reglaInicial: { alResponsable: true, roles: [ENCARGADO_REGIONAL] },
  async evaluar({ tx, hoy, parametros }) {
    const dias = parametros['alerta.rendicion_pendiente_dias'];
    // Más de N días desde la entrega: la entrega es anterior a hoy menos N días.
    const tarjetas = await tarjetasEntregadas(tx, {
      fechaEntrega: { lt: sumarDias(hoy, -dias) },
      rendiciones: { none: ENVIADA },
    });
    return tarjetas.map((tarjeta) => ({
      clave: claveDeTarjeta('RENDICION_PENDIENTE', tarjeta, tarjeta.fechaEntrega),
      unidadId: tarjeta.unidadCustodiaId,
      tarjetaId: tarjeta.id,
      responsableId: tarjeta.responsableCustodiaId,
      titulo: `Rendición pendiente: ${tarjeta.identificador}`,
      detalle: `La tarjeta ${tarjeta.identificador} se entregó el ${formatearFechaCalendario(tarjeta.fechaEntrega)} y no tiene una rendición enviada. La fecha límite para rendir es el ${formatearFechaCalendario(tarjeta.fechaLimiteRendicion)}.`,
    }));
  },
};

/**
 * Plazo por vencer (I.2): faltan N días o menos para la fecha límite de rendición y la rendición final
 * no se ha enviado. Una parcial no la resuelve.
 */
const plazoPorVencer: DefinicionDeAlerta = {
  tipo: 'PLAZO_POR_VENCER',
  severidad: 'ADVERTENCIA',
  seDesactiva: true,
  umbral: 'rendicion.aviso_anticipacion_dias',
  reglaInicial: { alResponsable: true, roles: [] },
  async evaluar({ tx, hoy, parametros }) {
    const dias = parametros['rendicion.aviso_anticipacion_dias'];
    // El día de la fecha límite todavía está por vencer: vence al terminar ese día.
    const tarjetas = await tarjetasEntregadas(tx, {
      fechaLimiteRendicion: { gte: hoy, lte: sumarDias(hoy, dias) },
      rendiciones: { none: FINAL_ENVIADA },
    });
    return tarjetas.map((tarjeta) => ({
      clave: claveDeTarjeta('PLAZO_POR_VENCER', tarjeta, tarjeta.fechaLimiteRendicion),
      unidadId: tarjeta.unidadCustodiaId,
      tarjetaId: tarjeta.id,
      responsableId: tarjeta.responsableCustodiaId,
      titulo: `Plazo de rendición por vencer: ${tarjeta.identificador}`,
      detalle: `La fecha límite para rendir la tarjeta ${tarjeta.identificador} es el ${formatearFechaCalendario(tarjeta.fechaLimiteRendicion)}.`,
    }));
  },
};

/** Plazo vencido (I.2): pasó la fecha límite sin rendición final enviada. */
const plazoVencido: DefinicionDeAlerta = {
  tipo: 'PLAZO_VENCIDO',
  severidad: 'CRITICA',
  seDesactiva: true,
  umbral: null,
  reglaInicial: { alResponsable: true, roles: [ENCARGADO_REGIONAL] },
  async evaluar({ tx, hoy }) {
    const tarjetas = await tarjetasEntregadas(tx, {
      fechaLimiteRendicion: { lt: hoy },
      rendiciones: { none: FINAL_ENVIADA },
    });
    return tarjetas.map((tarjeta) => ({
      clave: claveDeTarjeta('PLAZO_VENCIDO', tarjeta, tarjeta.fechaLimiteRendicion),
      unidadId: tarjeta.unidadCustodiaId,
      tarjetaId: tarjeta.id,
      responsableId: tarjeta.responsableCustodiaId,
      titulo: `Plazo de rendición vencido: ${tarjeta.identificador}`,
      detalle: `La fecha límite para rendir la tarjeta ${tarjeta.identificador} venció el ${formatearFechaCalendario(tarjeta.fechaLimiteRendicion)} sin rendición final enviada.`,
    }));
  },
};

/**
 * Estados de una tarjeta que todavía se puede usar: la Bloqueada se puede desbloquear. Una Vencida ya
 * no está por vencer.
 */
const ESTADOS_QUE_PUEDEN_VENCER: EstadoTarjeta[] = ['DISPONIBLE', 'ASIGNADA', 'BLOQUEADA'];

/**
 * Tarjeta por vencer (adicional): faltan N días o menos para su vencimiento y le queda saldo
 * disponible (RN-69, de `src/lib/saldos.ts`): una tarjeta con todo su monto gastado no avisa, y su
 * alerta se resuelve sola cuando el saldo llega a cero.
 */
const tarjetaPorVencer: DefinicionDeAlerta = {
  tipo: 'TARJETA_POR_VENCER',
  severidad: 'ADVERTENCIA',
  seDesactiva: true,
  umbral: 'tarjeta.aviso_vencimiento_dias',
  reglaInicial: { alResponsable: true, roles: [ENCARGADO_REGIONAL] },
  async evaluar({ tx, hoy, parametros }) {
    const dias = parametros['tarjeta.aviso_vencimiento_dias'];
    const tarjetas = await tx.tarjeta.findMany({
      where: {
        estado: { in: ESTADOS_QUE_PUEDEN_VENCER },
        fechaVencimiento: { gte: hoy, lte: sumarDias(hoy, dias) },
      },
      select: {
        id: true,
        identificador: true,
        unidadCustodiaId: true,
        responsableCustodiaId: true,
        fechaVencimiento: true,
        montoInicial: true,
        totalGastado: true,
      },
      orderBy: { id: 'asc' },
    });
    return tarjetas.flatMap(({ fechaVencimiento, montoInicial, totalGastado, ...tarjeta }) =>
      fechaVencimiento && saldoDisponible({ montoInicial, totalGastado }) > 0
        ? [
            {
              clave: claveDeTarjeta('TARJETA_POR_VENCER', tarjeta, fechaVencimiento),
              unidadId: tarjeta.unidadCustodiaId,
              tarjetaId: tarjeta.id,
              responsableId: tarjeta.responsableCustodiaId,
              titulo: `Tarjeta por vencer: ${tarjeta.identificador}`,
              detalle: `La tarjeta ${tarjeta.identificador} vence el ${formatearFechaCalendario(fechaVencimiento)} y le queda saldo.`,
            },
          ]
        : [],
    );
  },
};

/** Lo que guarda la verificación diaria de la cadena en `ejecucion_tarea` (T1.6). */
const resultadoDeLaVerificacion = z.object({
  integra: z.boolean(),
  primerEventoAlterado: z.string().nullable(),
});

/**
 * Bitácora alterada (aviso de T1.6; docs/08-seguridad.md, sección 7): la última verificación diaria
 * de la cadena de huellas la encontró alterada. Se resuelve cuando una verificación posterior la
 * encuentra íntegra. Es de la Dirección Nacional, y su regla no se desactiva.
 */
const bitacoraAlterada: DefinicionDeAlerta = {
  tipo: 'BITACORA_ALTERADA',
  severidad: 'CRITICA',
  seDesactiva: false,
  umbral: null,
  reglaInicial: { alResponsable: false, roles: ['Administrador de plataforma', 'Auditor'] },
  async evaluar({ tx }) {
    const ejecucion = await tx.ejecucionTarea.findFirst({
      where: { tarea: TAREA_DE_VERIFICACION_DE_LA_CADENA },
      orderBy: { franja: 'desc' },
      select: { iniciadaEn: true, detalle: true },
    });
    const resultado = resultadoDeLaVerificacion.safeParse(ejecucion?.detalle);
    if (!ejecucion || !resultado.success || resultado.data.integra) return [];
    const nacional = await tx.unidadOrganizacional.findFirst({
      where: { tipo: 'NACIONAL' },
      select: { id: true },
    });
    if (!nacional) return [];
    const desde = resultado.data.primerEventoAlterado;
    return [
      {
        clave: 'BITACORA_ALTERADA',
        unidadId: nacional.id,
        tarjetaId: null,
        responsableId: null,
        titulo: 'Bitácora alterada',
        detalle: `La verificación del ${formatearFecha(ejecucion.iniciadaEn)} encontró alterada la cadena de huellas de la bitácora${desde ? `, desde el evento N° ${desde}` : ''}. Revísela en la bitácora de auditoría.`,
      },
    ];
  },
};

export const DEFINICIONES_DE_ALERTA: readonly DefinicionDeAlerta[] = [
  rendicionPendiente,
  plazoPorVencer,
  plazoVencido,
  tarjetaPorVencer,
  bitacoraAlterada,
];

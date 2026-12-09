import type { Prisma, SeveridadAlerta, TipoAlerta } from '@/generated/prisma/client';
import { enlaceDeAlerta, PREFIJO_DEL_RECORDATORIO } from '@/lib/alertas';
import { diaEnChileComoFecha } from '@/lib/fechas';
import type { ClienteDeTransaccion } from '@/server/acciones/cliente';
import { leerParametros } from '@/server/parametros';

import {
  DEFINICIONES_DE_ALERTA,
  PARAMETROS_DE_LAS_ALERTAS,
  type CondicionDeAlerta,
} from './definiciones';
import { leerReglas, prepararDestinatarios, type ReglaDeAlerta } from './destinatarios';

/**
 * Motor de alertas (F.6, F.7, I.1 a I.4; docs/05-reglas-de-negocio.md, sección 6). Lo corre cada hora
 * la tarea `alertas.evaluar`, sin que nadie entre a la plataforma, dentro de la transacción de la
 * ejecución. En cada evaluación:
 *
 * 1. Calcula los casos que hoy cumplen la condición de cada tipo cuya regla está activa, con los
 *    umbrales vigentes de los parámetros.
 * 2. Resuelve las alertas activas cuyo caso ya no se cumple (RN-92), también las de una regla que se
 *    desactivó.
 * 3. Genera una alerta por cada caso nuevo, una sola activa por clave (RN-91).
 * 4. Recuerda las activas cuyo último aviso tiene `alerta.recordatorio_cada_dias` días o más (RN-93).
 * 5. Crea las notificaciones de las alertas generadas y recordadas para sus destinatarios, si la regla
 *    tiene activo el canal de la plataforma (RN-94).
 *
 * Correrla dos veces no duplica nada: una alerta activa no se vuelve a generar ni a recordar antes de
 * su plazo, y la base rechaza una segunda alerta activa con la misma clave. Generar, recordar y
 * resolver no deja eventos en la bitácora: la alerta guarda cuándo ocurrió cada cosa, y la ejecución
 * de la tarea queda en `ejecucion_tarea` con sus totales.
 */

/** Filas que se insertan o actualizan por vez (docs/07, trampas de Prisma 7). */
const POR_LOTE = 1000;

const UN_DIA = 24 * 60 * 60 * 1000;

export type ResultadoDeLaEvaluacion = {
  generadas: number;
  resueltas: number;
  recordadas: number;
  notificaciones: number;
};

type Caso = CondicionDeAlerta & { tipo: TipoAlerta; severidad: SeveridadAlerta };

const DATOS_PARA_AVISAR = {
  id: true,
  tipo: true,
  unidadId: true,
  tarjetaId: true,
  responsableId: true,
  titulo: true,
  detalle: true,
} as const satisfies Prisma.AlertaSelect;

type AlertaParaAvisar = Prisma.AlertaGetPayload<{ select: typeof DATOS_PARA_AVISAR }>;

function enLotes<T>(filas: readonly T[]): T[][] {
  const lotes: T[][] = [];
  for (let inicio = 0; inicio < filas.length; inicio += POR_LOTE) {
    lotes.push(filas.slice(inicio, inicio + POR_LOTE));
  }
  return lotes;
}

export async function evaluarAlertas(
  tx: ClienteDeTransaccion,
  ahora: Date,
): Promise<ResultadoDeLaEvaluacion> {
  const hoy = diaEnChileComoFecha(ahora);
  const parametros = await leerParametros(PARAMETROS_DE_LAS_ALERTAS, tx);
  const reglas = await leerReglas(tx);

  const vigentes = new Map<string, Caso>();
  for (const definicion of DEFINICIONES_DE_ALERTA) {
    if (!reglas.get(definicion.tipo)?.activa) continue;
    const condiciones = await definicion.evaluar({ tx, ahora, hoy, parametros });
    for (const condicion of condiciones) {
      vigentes.set(condicion.clave, {
        ...condicion,
        tipo: definicion.tipo,
        severidad: definicion.severidad,
      });
    }
  }

  const activas = await tx.alerta.findMany({
    where: { estado: 'ACTIVA' },
    select: { id: true, clave: true, generadaEn: true, ultimoRecordatorioEn: true },
    orderBy: { id: 'asc' },
  });

  let resueltas = 0;
  for (const lote of enLotes(activas.filter(({ clave }) => !vigentes.has(clave)))) {
    const { count } = await tx.alerta.updateMany({
      where: { id: { in: lote.map(({ id }) => id) }, estado: 'ACTIVA' },
      data: { estado: 'RESUELTA', resueltaEn: ahora },
    });
    resueltas += count;
  }

  const conAlertaActiva = new Set(activas.map(({ clave }) => clave));
  const generadas: AlertaParaAvisar[] = [];
  for (const lote of enLotes(
    [...vigentes.values()].filter(({ clave }) => !conAlertaActiva.has(clave)),
  )) {
    generadas.push(
      ...(await tx.alerta.createManyAndReturn({
        data: lote.map((caso) => ({
          tipo: caso.tipo,
          severidad: caso.severidad,
          clave: caso.clave,
          unidadId: caso.unidadId,
          tarjetaId: caso.tarjetaId,
          responsableId: caso.responsableId,
          titulo: caso.titulo,
          detalle: caso.detalle,
          generadaEn: ahora,
        })),
        // Si otra evaluación la generó recién, la base la omite (RN-91).
        skipDuplicates: true,
        select: DATOS_PARA_AVISAR,
      })),
    );
  }

  // Un recordatorio cada N días desde el último aviso: la generación o el recordatorio anterior.
  const limite = new Date(ahora.getTime() - parametros['alerta.recordatorio_cada_dias'] * UN_DIA);
  const porRecordar = activas.filter(
    ({ clave, generadaEn, ultimoRecordatorioEn }) =>
      vigentes.has(clave) && (ultimoRecordatorioEn ?? generadaEn) <= limite,
  );
  const recordadas: AlertaParaAvisar[] = [];
  for (const lote of enLotes(porRecordar)) {
    recordadas.push(
      ...(await tx.alerta.updateManyAndReturn({
        // Si otra evaluación la recordó recién, ya no cumple el plazo y no se recuerda dos veces.
        where: {
          id: { in: lote.map(({ id }) => id) },
          estado: 'ACTIVA',
          OR: [
            { ultimoRecordatorioEn: null, generadaEn: { lte: limite } },
            { ultimoRecordatorioEn: { lte: limite } },
          ],
        },
        data: { ultimoRecordatorioEn: ahora },
        select: DATOS_PARA_AVISAR,
      })),
    );
  }

  const notificaciones = await notificar(tx, reglas, ahora, [
    ...generadas.map((alerta) => ({ alerta, recordatorio: false })),
    ...recordadas.map((alerta) => ({ alerta, recordatorio: true })),
  ]);

  return {
    generadas: generadas.length,
    resueltas,
    recordadas: recordadas.length,
    notificaciones,
  };
}

/**
 * Crea una notificación por destinatario de cada alerta generada o recordada, si su regla tiene activo
 * el canal de la plataforma (RN-94). El recordatorio lleva «Recordatorio:» antes del título.
 */
async function notificar(
  tx: ClienteDeTransaccion,
  reglas: Map<TipoAlerta, ReglaDeAlerta>,
  ahora: Date,
  avisos: { alerta: AlertaParaAvisar; recordatorio: boolean }[],
): Promise<number> {
  const enLaPlataforma = avisos.filter(({ alerta }) => reglas.get(alerta.tipo)?.canalPlataforma);
  const destinatariosDe = await prepararDestinatarios(
    tx,
    reglas,
    enLaPlataforma.map(({ alerta }) => alerta),
    ahora,
  );
  const filas = enLaPlataforma.flatMap(({ alerta, recordatorio }) =>
    destinatariosDe(alerta).map((usuarioId): Prisma.NotificacionCreateManyInput => ({
      usuarioId,
      alertaId: alerta.id,
      titulo: recordatorio ? `${PREFIJO_DEL_RECORDATORIO}${alerta.titulo}` : alerta.titulo,
      cuerpo: alerta.detalle,
      url: enlaceDeAlerta(alerta),
      creadaEn: ahora,
    })),
  );
  let creadas = 0;
  for (const lote of enLotes(filas)) {
    creadas += (await tx.notificacion.createMany({ data: lote })).count;
  }
  return creadas;
}

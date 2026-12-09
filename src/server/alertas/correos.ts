import type { TipoAlerta } from '@/generated/prisma/client';
import {
  enlaceDeAlerta,
  PREFERENCIA_INICIAL,
  TIPOS_DE_ALERTA,
  type PreferenciaDeNotificacion,
} from '@/lib/alertas';
import { diaEnChileComoFecha } from '@/lib/fechas';
import { formatearFechaCalendario } from '@/lib/formato';
import type { ClienteDeTransaccion } from '@/server/acciones/cliente';
import type { CorreoPorEncolar } from '@/server/correo/bandeja';
import {
  correoDeAlerta,
  correoDeResumenDiario,
  type DatosDeLaPlataforma,
} from '@/server/correo/plantillas';
import { entorno } from '@/server/entorno';

import { DEFINICIONES_DE_ALERTA } from './definiciones';
import { leerReglas, prepararDestinatarios } from './destinatarios';

/**
 * Correo de las alertas (O.14; docs/05-reglas-de-negocio.md, sección 6): las preferencias de cada
 * persona, el correo de cada alerta al momento y el resumen diario.
 */

/** Alertas que lista un resumen diario. Las demás se cuentan y se ven en el centro de alertas. */
export const ALERTAS_POR_RESUMEN = 50;

/** Datos de la plataforma para los correos, del entorno validado. */
export function datosDeLaPlataforma(): DatosDeLaPlataforma {
  const { APP_URL, NEXT_PUBLIC_NOMBRE_PLATAFORMA } = entorno();
  return { plataforma: NEXT_PUBLIC_NOMBRE_PLATAFORMA, direccion: APP_URL.replace(/\/+$/, '') };
}

/** Las preferencias guardadas de un grupo de personas. Sin fila, rige `PREFERENCIA_INICIAL`. */
export async function leerPreferencias(
  tx: ClienteDeTransaccion,
  usuarioIds: readonly string[],
): Promise<(usuarioId: string, tipo: TipoAlerta) => PreferenciaDeNotificacion> {
  const filas =
    usuarioIds.length === 0
      ? []
      : await tx.preferenciaNotificacion.findMany({
          where: { usuarioId: { in: [...usuarioIds] } },
          select: {
            usuarioId: true,
            tipoAlerta: true,
            plataforma: true,
            correo: true,
            modoCorreo: true,
          },
        });
  const guardadas = new Map(
    filas.map(({ usuarioId, tipoAlerta, ...preferencia }) => [
      `${usuarioId}:${tipoAlerta}`,
      preferencia,
    ]),
  );
  return (usuarioId, tipo) => guardadas.get(`${usuarioId}:${tipo}`) ?? PREFERENCIA_INICIAL;
}

/** Lo que el correo necesita de una alerta. */
export type AlertaParaElCorreo = {
  id: string;
  tipo: TipoAlerta;
  unidadId: string;
  tarjetaId: string | null;
  titulo: string;
  detalle: string;
};

/** El plazo que define cada tipo de alerta de una tarjeta, si tiene uno. */
function plazoDe(
  tipo: TipoAlerta,
  tarjeta: { fechaLimiteRendicion: Date | null; fechaVencimiento: Date | null } | undefined,
): string | null {
  if (!tarjeta) return null;
  switch (tipo) {
    case 'RENDICION_PENDIENTE':
    case 'PLAZO_POR_VENCER':
    case 'PLAZO_VENCIDO':
      return tarjeta.fechaLimiteRendicion
        ? formatearFechaCalendario(tarjeta.fechaLimiteRendicion)
        : null;
    case 'TARJETA_POR_VENCER':
      return tarjeta.fechaVencimiento ? formatearFechaCalendario(tarjeta.fechaVencimiento) : null;
    default:
      return null;
  }
}

/**
 * Los correos de un grupo de avisos (RN-94): uno por persona y alerta, con el tipo, el registro, la
 * unidad, el plazo y el enlace. Lee las personas, las unidades y las tarjetas una vez para todo el
 * grupo, una lectura tras otra (docs/07, trampas de Prisma 7).
 */
export async function correosDeAlertas(
  tx: ClienteDeTransaccion,
  avisos: readonly {
    alerta: AlertaParaElCorreo;
    recordatorio: boolean;
    usuarioIds: readonly string[];
  }[],
): Promise<CorreoPorEncolar[]> {
  const conDestinatarios = avisos.filter(({ usuarioIds }) => usuarioIds.length > 0);
  if (conDestinatarios.length === 0) return [];

  const personas = new Map(
    (
      await tx.user.findMany({
        where: { id: { in: [...new Set(conDestinatarios.flatMap((a) => a.usuarioIds))] } },
        select: { id: true, name: true, email: true },
      })
    ).map((persona) => [persona.id, persona]),
  );
  const unidades = new Map(
    (
      await tx.unidadOrganizacional.findMany({
        where: { id: { in: [...new Set(conDestinatarios.map((a) => a.alerta.unidadId))] } },
        select: { id: true, codigo: true, nombre: true },
      })
    ).map(({ id, codigo, nombre }) => [id, `${codigo} · ${nombre}`]),
  );
  const tarjetaIds = [
    ...new Set(
      conDestinatarios.flatMap(({ alerta }) => (alerta.tarjetaId ? [alerta.tarjetaId] : [])),
    ),
  ];
  const tarjetas = new Map(
    (tarjetaIds.length === 0
      ? []
      : await tx.tarjeta.findMany({
          where: { id: { in: tarjetaIds } },
          select: {
            id: true,
            identificador: true,
            fechaLimiteRendicion: true,
            fechaVencimiento: true,
          },
        })
    ).map((tarjeta) => [tarjeta.id, tarjeta]),
  );

  const plataforma = datosDeLaPlataforma();
  return conDestinatarios.flatMap(({ alerta, recordatorio, usuarioIds }) => {
    const tarjeta = alerta.tarjetaId ? tarjetas.get(alerta.tarjetaId) : undefined;
    return usuarioIds.flatMap((usuarioId): CorreoPorEncolar[] => {
      const persona = personas.get(usuarioId);
      if (!persona) return [];
      return [
        {
          mensaje: correoDeAlerta({
            ...plataforma,
            para: persona.email,
            nombre: persona.name,
            recordatorio,
            alerta: {
              tipo: TIPOS_DE_ALERTA[alerta.tipo].nombre,
              titulo: alerta.titulo,
              detalle: alerta.detalle,
              registro: tarjeta ? `Tarjeta ${tarjeta.identificador}` : null,
              unidad: unidades.get(alerta.unidadId) ?? '—',
              plazo: plazoDe(alerta.tipo, tarjeta),
              url: enlaceDeAlerta(alerta),
            },
          }),
          plantilla: 'ALERTA',
          usuarioId,
          alertaId: alerta.id,
        },
      ];
    });
  });
}

/**
 * Los resúmenes diarios (O.14): a cada persona que eligió «Resumen diario» para algún tipo, un correo
 * con sus alertas activas de esos tipos, las más nuevas primero. Solo de los tipos cuya regla está
 * activa y tiene el canal de correo, y a quienes hoy son sus destinatarios (RN-94).
 */
export async function resumenesDiarios(
  tx: ClienteDeTransaccion,
  ahora: Date,
): Promise<CorreoPorEncolar[]> {
  const reglas = await leerReglas(tx);
  const tipos = DEFINICIONES_DE_ALERTA.map(({ tipo }) => tipo).filter((tipo) => {
    const regla = reglas.get(tipo);
    return regla?.activa && regla.canalCorreo;
  });
  const eligieron = await tx.preferenciaNotificacion.findMany({
    where: {
      tipoAlerta: { in: tipos },
      correo: true,
      modoCorreo: 'RESUMEN_DIARIO',
      usuario: { estado: 'ACTIVO' },
    },
    select: { usuarioId: true, tipoAlerta: true },
  });
  if (eligieron.length === 0) return [];
  const eligio = new Set(
    eligieron.map(({ usuarioId, tipoAlerta }) => `${usuarioId}:${tipoAlerta}`),
  );

  const activas = await tx.alerta.findMany({
    where: { estado: 'ACTIVA', tipo: { in: [...new Set(eligieron.map((e) => e.tipoAlerta))] } },
    select: {
      id: true,
      tipo: true,
      unidadId: true,
      tarjetaId: true,
      responsableId: true,
      titulo: true,
      detalle: true,
    },
    orderBy: [{ generadaEn: 'desc' }, { id: 'desc' }],
  });
  const destinatariosDe = await prepararDestinatarios(tx, reglas, activas, ahora);

  const porPersona = new Map<string, typeof activas>();
  for (const alerta of activas) {
    for (const usuarioId of destinatariosDe(alerta)) {
      if (!eligio.has(`${usuarioId}:${alerta.tipo}`)) continue;
      porPersona.set(usuarioId, [...(porPersona.get(usuarioId) ?? []), alerta]);
    }
  }
  if (porPersona.size === 0) return [];

  const personas = await tx.user.findMany({
    where: { id: { in: [...porPersona.keys()] } },
    select: { id: true, name: true, email: true },
    orderBy: { id: 'asc' },
  });
  const plataforma = datosDeLaPlataforma();
  const fecha = formatearFechaCalendario(diaEnChileComoFecha(ahora));
  return personas.map((persona): CorreoPorEncolar => {
    const alertas = porPersona.get(persona.id) ?? [];
    return {
      mensaje: correoDeResumenDiario({
        ...plataforma,
        para: persona.email,
        nombre: persona.name,
        fecha,
        total: alertas.length,
        alertas: alertas.slice(0, ALERTAS_POR_RESUMEN).map((alerta) => ({
          titulo: alerta.titulo,
          detalle: alerta.detalle,
          url: enlaceDeAlerta(alerta),
        })),
      }),
      plantilla: 'RESUMEN_DIARIO',
      usuarioId: persona.id,
    };
  });
}

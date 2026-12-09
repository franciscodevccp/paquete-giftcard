import {
  PREFERENCIA_INICIAL,
  SIEMPRE_EN_LA_PLATAFORMA,
  textoDeLaPreferencia,
  TIPOS_DE_ALERTA,
  type EdicionDePreferencias,
  type EdicionDeReglaDeAlerta,
  type PreferenciaDeNotificacion,
} from '@/lib/alertas';
import type { ContextoDeServicio } from '@/server/acciones/cliente';
import { DEFINICIONES_DE_ALERTA } from '@/server/alertas/definiciones';
import { ErrorDeConflicto, ErrorDeValidacion, ErrorNoEncontrado } from '@/server/errores';
import { exigirPermiso, exigirPermisoNacional } from '@/server/permisos/verificar';

/**
 * Reglas de alerta y notificaciones (T7.2: RN-94, RN-95; docs/05-reglas-de-negocio.md, sección 6).
 *
 * - Una regla vale para toda la institución: editarla exige `alertas.configurar` con alcance
 *   nacional. El cambio rige desde la evaluación siguiente del motor, y queda en la bitácora con los
 *   valores anterior y nuevo. Los umbrales son parámetros y se cambian en su ficha.
 * - Cada persona marca como leídas solo sus notificaciones, con `alertas.ver`. La de otra persona
 *   responde «no encontrado».
 * - Cada persona elige, con `alertas.ver`, cómo recibe cada tipo de alerta (O.14, T7.3): en la
 *   plataforma, por correo, y el correo al momento o en el resumen diario. Solo cambia las suyas.
 */

const PERMISO_PARA_VER = 'alertas.ver';
const PERMISO_PARA_CONFIGURAR = 'alertas.configurar';

/** Un cambio de una regla: activa, canales, aviso al responsable y roles destinatarios (RN-95). */
export async function editarReglaDeAlerta(
  entrada: EdicionDeReglaDeAlerta,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO_PARA_CONFIGURAR);
  const regla = await ctx.tx.reglaAlerta.findUnique({
    where: { id: entrada.id },
    select: {
      id: true,
      tipo: true,
      activa: true,
      canalPlataforma: true,
      canalCorreo: true,
      alResponsable: true,
    },
  });
  const definicion = DEFINICIONES_DE_ALERTA.find(({ tipo }) => tipo === regla?.tipo);
  if (!regla || !definicion) throw new ErrorNoEncontrado(`Regla de alerta ${entrada.id}`);
  const nombre = TIPOS_DE_ALERTA[regla.tipo].nombre;
  if (!entrada.activa && !definicion.seDesactiva) {
    throw new ErrorDeValidacion({
      activa: [`La alerta «${nombre}» no se desactiva: es un control de seguridad.`],
    });
  }

  const elegidos = [...new Set(entrada.roles)];
  const roles =
    elegidos.length === 0
      ? []
      : await ctx.tx.rol.findMany({
          where: {
            id: { in: elegidos },
            activo: true,
            permisos: { some: { permiso: { clave: PERMISO_PARA_VER } } },
          },
          select: { id: true, nombre: true },
        });
  if (roles.length !== elegidos.length) {
    throw new ErrorDeValidacion({
      roles: ['Elija roles activos que puedan ver alertas. Recargue la página e intente de nuevo.'],
    });
  }
  const actuales = await ctx.tx.reglaAlertaRol.findMany({
    where: { reglaId: regla.id },
    select: { rol: { select: { id: true, nombre: true } } },
  });

  const { count } = await ctx.tx.reglaAlerta.updateMany({
    where: { id: regla.id, version: entrada.version },
    data: {
      activa: entrada.activa,
      canalPlataforma: entrada.canalPlataforma,
      canalCorreo: entrada.canalCorreo,
      alResponsable: entrada.alResponsable,
      version: { increment: 1 },
      actualizadoPorId: ctx.usuario.id,
      actualizadoEn: new Date(),
    },
  });
  if (count === 0)
    throw new ErrorDeConflicto(`Regla de alerta ${regla.tipo}, versión ${entrada.version}`);

  const antes = new Set(actuales.map(({ rol }) => rol.id));
  const quitar = [...antes].filter((id) => !elegidos.includes(id));
  const agregar = elegidos.filter((id) => !antes.has(id));
  if (quitar.length > 0) {
    await ctx.tx.reglaAlertaRol.deleteMany({
      where: { reglaId: regla.id, rolId: { in: quitar } },
    });
  }
  if (agregar.length > 0) {
    await ctx.tx.reglaAlertaRol.createMany({
      data: agregar.map((rolId) => ({ reglaId: regla.id, rolId })),
    });
  }

  // Solo los campos que cambiaron (docs/04, `EventoAuditoria`).
  const datosAntes: Record<string, unknown> = {};
  const datosDespues: Record<string, unknown> = {};
  for (const campo of ['activa', 'canalPlataforma', 'canalCorreo', 'alResponsable'] as const) {
    if (regla[campo] !== entrada[campo]) {
      datosAntes[campo] = regla[campo];
      datosDespues[campo] = entrada[campo];
    }
  }
  if (quitar.length > 0 || agregar.length > 0) {
    const nombres = (lista: { nombre: string }[]) =>
      lista.map((rol) => rol.nombre).sort((a, b) => a.localeCompare(b, 'es'));
    datosAntes.rolesDestinatarios = nombres(actuales.map(({ rol }) => rol));
    datosDespues.rolesDestinatarios = nombres(roles);
  }
  ctx.anotarEvento({
    descripcion: `Editó la regla de alerta «${nombre}»`,
    entidadTipo: 'ReglaAlerta',
    entidadId: regla.id,
    entidadFolio: nombre,
    datosAntes,
    datosDespues,
  });
  return { id: regla.id };
}

/** Marca como leída una notificación del usuario. Si ya estaba leída, no cambia nada. */
export async function marcarNotificacionLeida(
  entrada: { notificacionId: string },
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermiso(ctx.usuario, PERMISO_PARA_VER);
  const notificacion = await ctx.tx.notificacion.findFirst({
    where: { id: entrada.notificacionId, usuarioId: ctx.usuario.id },
    select: { id: true, titulo: true, leidaEn: true },
  });
  if (!notificacion) throw new ErrorNoEncontrado(`Notificación ${entrada.notificacionId}`);
  if (!notificacion.leidaEn) {
    await ctx.tx.notificacion.updateMany({
      where: { id: notificacion.id, leidaEn: null },
      data: { leidaEn: new Date() },
    });
  }
  ctx.anotarEvento({
    descripcion: `Marcó como leída la notificación «${notificacion.titulo}»`,
    entidadTipo: 'Notificacion',
    entidadId: notificacion.id,
  });
  return { id: notificacion.id };
}

/** Marca como leídas todas las notificaciones no leídas del usuario. */
export async function marcarTodasLasNotificacionesLeidas(
  _entrada: Record<string, never>,
  ctx: ContextoDeServicio,
): Promise<{ marcadas: number }> {
  exigirPermiso(ctx.usuario, PERMISO_PARA_VER);
  const { count } = await ctx.tx.notificacion.updateMany({
    where: { usuarioId: ctx.usuario.id, leidaEn: null },
    data: { leidaEn: new Date() },
  });
  ctx.anotarEvento({
    descripcion:
      count === 1 ? 'Marcó como leída 1 notificación' : `Marcó como leídas ${count} notificaciones`,
    datosDespues: { notificaciones: count },
  });
  return { marcadas: count };
}

/** Si dos preferencias dicen lo mismo. */
function mismaPreferencia(a: PreferenciaDeNotificacion, b: PreferenciaDeNotificacion): boolean {
  return a.plataforma === b.plataforma && a.correo === b.correo && a.modoCorreo === b.modoCorreo;
}

/**
 * Guarda las preferencias de notificación del usuario (O.14): para cada tipo de alerta, si la recibe
 * en la plataforma, si la recibe por correo y si el correo llega al momento o en el resumen diario.
 * Un tipo sin preferencia guardada sigue la inicial: en la plataforma y por correo, al momento.
 * «Bitácora alterada» siempre llega en la plataforma, porque es un control de seguridad (también lo
 * sostiene un `CHECK`). Rige desde la evaluación siguiente del motor. La bitácora guarda, de los
 * tipos que cambiaron, la preferencia anterior y la nueva.
 */
export async function guardarPreferenciasDeNotificacion(
  entrada: EdicionDePreferencias,
  ctx: ContextoDeServicio,
): Promise<{ cambiadas: number }> {
  exigirPermiso(ctx.usuario, PERMISO_PARA_VER);
  const definidos = new Set<string>(DEFINICIONES_DE_ALERTA.map(({ tipo }) => tipo));
  if (entrada.preferencias.some(({ tipo }) => !definidos.has(tipo))) {
    throw new ErrorDeValidacion({
      preferencias: ['La plataforma todavía no genera alertas de uno de esos tipos.'],
    });
  }
  if (
    entrada.preferencias.some(
      ({ tipo, plataforma }) => tipo === SIEMPRE_EN_LA_PLATAFORMA && !plataforma,
    )
  ) {
    throw new ErrorDeValidacion({
      preferencias: [
        `«${TIPOS_DE_ALERTA[SIEMPRE_EN_LA_PLATAFORMA].nombre}» siempre llega en la plataforma: es un control de seguridad.`,
      ],
    });
  }

  const guardadas = new Map(
    (
      await ctx.tx.preferenciaNotificacion.findMany({
        where: { usuarioId: ctx.usuario.id },
        select: { tipoAlerta: true, plataforma: true, correo: true, modoCorreo: true },
      })
    ).map(({ tipoAlerta, ...preferencia }) => [tipoAlerta, preferencia]),
  );

  const antes: string[] = [];
  const despues: string[] = [];
  const ahora = new Date();
  for (const { tipo, ...nueva } of entrada.preferencias) {
    const actual = guardadas.get(tipo) ?? PREFERENCIA_INICIAL;
    if (mismaPreferencia(actual, nueva)) continue;
    // Una sola fila por persona y tipo (índice único): si otra solicitud la creó recién, se actualiza.
    await ctx.tx.preferenciaNotificacion.upsert({
      where: { usuarioId_tipoAlerta: { usuarioId: ctx.usuario.id, tipoAlerta: tipo } },
      create: { usuarioId: ctx.usuario.id, tipoAlerta: tipo, ...nueva, actualizadoEn: ahora },
      update: { ...nueva, actualizadoEn: ahora },
    });
    const nombre = TIPOS_DE_ALERTA[tipo].nombre;
    antes.push(`${nombre}: ${textoDeLaPreferencia(actual)}`);
    despues.push(`${nombre}: ${textoDeLaPreferencia(nueva)}`);
  }

  ctx.anotarEvento({
    descripcion:
      antes.length === 0
        ? 'Guardó sus preferencias de notificación, sin cambios'
        : 'Cambió sus preferencias de notificación',
    entidadTipo: 'Usuario',
    entidadId: ctx.usuario.id,
    entidadFolio: ctx.usuario.nombre,
    ...(antes.length > 0
      ? {
          datosAntes: { preferencias: antes.join('; ') },
          datosDespues: { preferencias: despues.join('; ') },
        }
      : {}),
  });
  return { cambiadas: antes.length };
}

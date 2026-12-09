import type { EstadoCorreo, PlantillaCorreo, Prisma } from '@/generated/prisma/client';
import { inicioDelDiaDe } from '@/lib/fechas';
import type { ClienteDeTransaccion } from '@/server/acciones/cliente';
import { db } from '@/server/db';
import { registro } from '@/server/registro';

import { correo } from './index';
import { limitesDeCorreo, motivoDeBloqueo, type LimitesDeCorreo } from './limites';
import { ErrorDeEnvio, type MensajeDeCorreo } from './tipos';

/**
 * Bandeja de salida (O.14; docs/05-reglas-de-negocio.md, sección 6). Todo correo de la plataforma
 * pasa por ella:
 *
 * 1. `encolarCorreos` lo deja en la bandeja, en la transacción de la operación que lo origina. En la
 *    DEMO aplica sus límites: un correo a un dominio no permitido, o sobre el tope diario, queda
 *    «Bloqueado en la DEMO» con su motivo y no se envía.
 * 2. `enviarCorreoDeLaBandeja`, ya confirmada esa transacción, lo toma, lo envía y guarda el
 *    resultado: «Enviado», o de vuelta «En cola» con el error si se puede reintentar, o «Error».
 * 3. `enviarCorreosPendientes`, que corren las tareas de correo, envía lo que quedó en cola.
 */

/** Intentos de envío de un correo, contando el primero. */
export const MAXIMO_DE_INTENTOS = 3;

/** Espera desde el último intento antes de volver a enviar un correo en cola. */
export const ESPERA_ENTRE_INTENTOS_MS = 60_000;

/**
 * Un correo de recuperación que no se envió en este plazo ya no se envía: su contenido no se guarda,
 * así que solo lo puede enviar el proceso que lo encoló.
 */
const PLAZO_SIN_CONTENIDO_MS = 10 * 60_000;

/** Correos en cola que se envían por vez, uno tras otro. */
const POR_RONDA = 100;

/** Filas que se insertan por vez (docs/07, trampas de Prisma 7). */
const POR_LOTE = 1000;

export type CorreoPorEncolar = {
  mensaje: MensajeDeCorreo;
  plantilla: PlantillaCorreo;
  /** Cuenta destinataria, si el correo va a una persona de la plataforma. */
  usuarioId?: string | null;
  /** Alerta que avisa, en un correo de alerta. */
  alertaId?: string | null;
};

/** Un correo ya en la bandeja, con su estado y, si quedó bloqueado en la DEMO, el motivo. */
export type CorreoEncolado = { id: string; estado: EstadoCorreo; error: string | null };

/**
 * Deja correos en la bandeja de salida, dentro de la transacción de la operación que los origina.
 * Devuelve cada uno con su estado: «En cola», o «Bloqueado en la DEMO». El contenido de la
 * recuperación de acceso no se guarda (`CHECK`): su enlace vale como una contraseña.
 */
export async function encolarCorreos(
  tx: ClienteDeTransaccion,
  correos: readonly CorreoPorEncolar[],
  limites: LimitesDeCorreo | null = limitesDeCorreo(),
): Promise<CorreoEncolado[]> {
  if (correos.length === 0) return [];
  // La bandeja usa la hora real, también cuando la operación que encola trae otra fecha.
  const ahora = new Date();
  let enviadosHoy = limites
    ? await tx.correoEnviado.count({
        where: { creadoEn: { gte: inicioDelDiaDe(ahora) }, estado: { not: 'BLOQUEADO_DEMO' } },
      })
    : 0;

  const filas = correos.map(({ mensaje, plantilla, usuarioId, alertaId }) => {
    const motivo = motivoDeBloqueo(mensaje.para, limites, enviadosHoy);
    if (!motivo) enviadosHoy += 1;
    const guardaContenido = plantilla !== 'RECUPERACION_DE_ACCESO';
    return {
      destinatario: mensaje.para,
      usuarioId: usuarioId ?? null,
      asunto: mensaje.asunto,
      plantilla,
      texto: guardaContenido ? mensaje.texto : null,
      html: guardaContenido ? (mensaje.html ?? '') : null,
      estado: motivo ? ('BLOQUEADO_DEMO' as const) : ('EN_COLA' as const),
      error: motivo,
      alertaId: alertaId ?? null,
      creadoEn: ahora,
    };
  });

  const encolados: CorreoEncolado[] = [];
  for (let inicio = 0; inicio < filas.length; inicio += POR_LOTE) {
    encolados.push(
      ...(await tx.correoEnviado.createManyAndReturn({
        data: filas.slice(inicio, inicio + POR_LOTE),
        select: { id: true, estado: true, error: true },
      })),
    );
  }
  const bloqueados = encolados.filter(({ estado }) => estado === 'BLOQUEADO_DEMO').length;
  if (bloqueados > 0) {
    registro.warn({ bloqueados }, 'Correos bloqueados por los límites de la DEMO');
  }
  return encolados;
}

/** Texto del error de un envío, sin trazas: lo ve la administración en la bandeja. */
function motivoDelError(error: unknown): string {
  if (error instanceof ErrorDeEnvio) return error.message.slice(0, 1000);
  return 'Error inesperado al enviar el correo.';
}

/** Un correo en cola que se puede intentar ahora: nunca se intentó, o el último intento ya esperó. */
function disponibleParaIntentar(ahora: Date) {
  return {
    estado: 'EN_COLA' as const,
    OR: [
      { ultimoIntentoEn: null },
      { ultimoIntentoEn: { lte: new Date(ahora.getTime() - ESPERA_ENTRE_INTENTOS_MS) } },
    ],
  };
}

/**
 * Envía un correo «En cola» de la bandeja y guarda el resultado. Primero lo toma: aumenta sus
 * intentos solo si sigue disponible y nadie más lo tomó (compara los intentos y exige la espera desde
 * el último intento), así dos procesos no lo envían a la vez. El resultado se guarda solo si nadie lo
 * tomó después. La clave de idempotencia es su identificador: si un reintento repite un envío que sí
 * llegó, el proveedor no lo envía dos veces. `contenido` trae el mensaje de un correo que no guarda
 * su contenido, como la recuperación de acceso; ese correo no se reintenta. Devuelve el estado final
 * del correo, o «En cola» si otro proceso lo está enviando o si se volverá a intentar.
 */
export async function enviarCorreoDeLaBandeja(
  id: string,
  contenido?: MensajeDeCorreo,
): Promise<EstadoCorreo | null> {
  const fila = await db.correoEnviado.findUnique({
    where: { id },
    select: {
      estado: true,
      intentos: true,
      destinatario: true,
      asunto: true,
      texto: true,
      html: true,
    },
  });
  if (!fila) return null;
  if (fila.estado !== 'EN_COLA') return fila.estado;
  const mensaje =
    contenido ??
    (fila.texto === null
      ? null
      : { para: fila.destinatario, asunto: fila.asunto, texto: fila.texto, html: fila.html ?? '' });
  if (!mensaje) return 'EN_COLA';

  const intento = fila.intentos + 1;
  const ahora = new Date();
  const { count } = await db.correoEnviado.updateMany({
    where: { id, intentos: fila.intentos, ...disponibleParaIntentar(ahora) },
    data: { intentos: intento, ultimoIntentoEn: ahora },
  });
  if (count === 0) return 'EN_COLA';
  // Guarda el resultado de este intento, salvo que otro proceso haya tomado el correo después.
  const guardar = (data: Prisma.CorreoEnviadoUpdateManyMutationInput) =>
    db.correoEnviado.updateMany({ where: { id, intentos: intento }, data });

  try {
    const { idProveedor } = await correo().enviar(mensaje, { claveDeIdempotencia: id });
    await guardar({ estado: 'ENVIADO', idProveedor, enviadoEn: new Date(), error: null });
    return 'ENVIADO';
  } catch (error) {
    // Un error inesperado (de red, por ejemplo) se reintenta; uno del proveedor dice si se puede.
    const reintentable = error instanceof ErrorDeEnvio ? error.reintentable : true;
    const sigueEnCola = reintentable && intento < MAXIMO_DE_INTENTOS && fila.texto !== null;
    await guardar({ estado: sigueEnCola ? 'EN_COLA' : 'ERROR', error: motivoDelError(error) });
    registro.warn(
      { err: error, correo: id, intento, sigueEnCola },
      'No se pudo enviar un correo de la bandeja',
    );
    return sigueEnCola ? 'EN_COLA' : 'ERROR';
  }
}

export type ResultadoDelEnvio = { enviados: number; errores: number; enCola: number };

/**
 * Envía los correos que esperan en la bandeja: los nuevos, y los que fallaron hace al menos
 * `ESPERA_ENTRE_INTENTOS_MS`. Antes, marca con error los de recuperación que nadie alcanzó a enviar:
 * su contenido no se guardó. Se puede correr dos veces a la vez: cada correo lo envía uno solo.
 */
export async function enviarCorreosPendientes(
  ahora: Date = new Date(),
): Promise<ResultadoDelEnvio> {
  await db.correoEnviado.updateMany({
    where: {
      estado: 'EN_COLA',
      texto: null,
      creadoEn: { lt: new Date(ahora.getTime() - PLAZO_SIN_CONTENIDO_MS) },
    },
    data: {
      estado: 'ERROR',
      error:
        'El envío no se completó, y el contenido de este correo no se guarda: hay que pedirlo de nuevo.',
    },
  });

  const pendientes = await db.correoEnviado.findMany({
    where: { texto: { not: null }, ...disponibleParaIntentar(ahora) },
    select: { id: true },
    orderBy: { creadoEn: 'asc' },
    take: POR_RONDA,
  });

  const resultado: ResultadoDelEnvio = { enviados: 0, errores: 0, enCola: 0 };
  for (const { id } of pendientes) {
    const estado = await enviarCorreoDeLaBandeja(id);
    if (estado === 'ENVIADO') resultado.enviados += 1;
    else if (estado === 'ERROR') resultado.errores += 1;
    else resultado.enCola += 1;
  }
  return resultado;
}

/**
 * Encola y envía en el acto un correo que no guarda su contenido, como la recuperación de acceso. Si
 * el envío falla, queda «Error»: no se reintenta, porque el contenido no se guardó.
 */
export async function enviarSinGuardarContenido(
  porEncolar: CorreoPorEncolar,
): Promise<EstadoCorreo | null> {
  const [encolado] = await db.$transaction((tx) => encolarCorreos(tx, [porEncolar]));
  if (!encolado || encolado.estado !== 'EN_COLA') return encolado?.estado ?? null;
  return enviarCorreoDeLaBandeja(encolado.id, porEncolar.mensaje);
}

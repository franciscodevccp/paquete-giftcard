import { Prisma } from '@/generated/prisma/client';
import type {
  Bitacora,
  ClienteDeTransaccion,
  DetalleDeEvento,
  EventoDeBitacora,
} from '@/server/acciones/cliente';
import { db } from '@/server/db';

import { aJson, calcularHuella, type ContenidoDeEvento, type ValorJson } from './huella';

/**
 * Bitácora de auditoría (B.4, J.13; docs/08-seguridad.md, sección 7). `registrarEnBitacora` es la
 * única función que escribe eventos: la usan el cliente de acciones y las tareas programadas.
 *
 * Cada evento lleva la huella del anterior. Para que dos transacciones no encadenen sus eventos al
 * mismo anterior, quien escribe toma primero la punta de la cadena (`cadena_auditoria`), que queda
 * bloqueada hasta que su transacción termina: las escrituras de la bitácora se hacen en fila.
 */

/**
 * Evento que no hace una persona sino la plataforma, como la copia de la configuración o del
 * catálogo de permisos al iniciar. Se muestra con el usuario «Sistema».
 */
export function eventoDeLaPlataforma(
  modulo: string,
  accion: string,
  detalle: DetalleDeEvento,
): EventoDeBitacora {
  return {
    ...detalle,
    fecha: new Date(),
    usuario: null,
    modulo,
    accion,
    resultado: 'OK',
    ip: null,
    agenteUsuario: null,
  };
}

/** La punta de la cadena es una sola fila. */
const PUNTA = 1;

/** Largo máximo del navegador que se guarda, como en el registro de accesos. */
const LARGO_MAXIMO_DEL_NAVEGADOR = 500;

/**
 * Eventos por inserción. Con más parámetros de los que acepta PostgreSQL, Prisma divide un
 * `createMany` en partes que manda en paralelo por la misma conexión (docs/07, trampas). Los lotes
 * van uno tras otro, para que los eventos queden en el orden de la cadena.
 */
const EVENTOS_POR_LOTE = 1000;

/** Campos de un evento tal como se guardan y entran en su huella. */
export function contenidoDelEvento(evento: EventoDeBitacora): ContenidoDeEvento {
  return {
    fecha: evento.fecha,
    usuarioId: evento.usuario?.id ?? null,
    usuarioNombre: evento.usuario?.nombre ?? null,
    rolNombre: evento.usuario?.rol ?? null,
    modulo: evento.modulo,
    accion: evento.accion,
    entidadTipo: evento.entidadTipo ?? null,
    entidadId: evento.entidadId ?? null,
    entidadFolio: evento.entidadFolio ?? null,
    descripcion: evento.descripcion,
    datosAntes: aJson(evento.datosAntes),
    datosDespues: aJson(evento.datosDespues),
    resultado: evento.resultado,
    ip: evento.ip,
    agenteUsuario: evento.agenteUsuario?.slice(0, LARGO_MAXIMO_DEL_NAVEGADOR) ?? null,
  };
}

/** Un valor JSON para una columna opcional: null es la columna vacía, no el JSON `null`. */
function columnaJson(valor: ValorJson): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return valor === null ? Prisma.DbNull : (valor as Prisma.InputJsonValue);
}

/**
 * Escribe eventos en la bitácora, en orden y dentro de la transacción `tx`: si la transacción no
 * se confirma, tampoco quedan los eventos. Los encadena a la punta y la mueve al último.
 */
export async function registrarEnBitacora(
  tx: ClienteDeTransaccion,
  eventos: readonly EventoDeBitacora[],
): Promise<void> {
  if (eventos.length === 0) return;

  // El upsert bloquea la punta hasta el fin de la transacción: otra escritura espera aquí. La
  // lectura siguiente ve la punta que dejó la última transacción confirmada.
  await tx.cadenaAuditoria.upsert({
    where: { id: PUNTA },
    create: { id: PUNTA },
    update: { actualizadaEn: new Date() },
  });
  const punta = await tx.cadenaAuditoria.findUniqueOrThrow({ where: { id: PUNTA } });

  let anterior = punta.ultimoHash;
  const filas = eventos.map((evento): Prisma.EventoAuditoriaCreateManyInput => {
    const contenido = contenidoDelEvento(evento);
    const hash = calcularHuella(contenido, anterior);
    const fila = {
      ...contenido,
      datosAntes: columnaJson(contenido.datosAntes),
      datosDespues: columnaJson(contenido.datosDespues),
      resultado: evento.resultado,
      hashAnterior: anterior,
      hash,
    };
    anterior = hash;
    return fila;
  });

  for (let inicio = 0; inicio < filas.length; inicio += EVENTOS_POR_LOTE) {
    await tx.eventoAuditoria.createMany({ data: filas.slice(inicio, inicio + EVENTOS_POR_LOTE) });
  }
  await tx.cadenaAuditoria.update({
    where: { id: PUNTA },
    data: { ultimoHash: anterior, eventos: { increment: filas.length } },
  });
}

/**
 * Bitácora del cliente de acciones: con `tx`, escribe en la transacción de la acción; sin ella
 * (el rechazo de una acción), en una transacción propia.
 */
export const bitacoraDeLaAplicacion: Bitacora = {
  async registrar(eventos, tx) {
    if (tx) return registrarEnBitacora(tx, eventos);
    await db.$transaction((propia) => registrarEnBitacora(propia, eventos));
  },
};

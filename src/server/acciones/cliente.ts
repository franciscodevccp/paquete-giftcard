import { headers } from 'next/headers';
import { unstable_rethrow } from 'next/navigation';
import type { Logger } from 'pino';
import { z } from 'zod';

import type { Prisma } from '@/generated/prisma/client';
import { db } from '@/server/db';
import {
  ErrorDeAplicacion,
  ErrorDeValidacion,
  ErrorNoAutenticado,
  ErrorSinPermiso,
  generarCodigoDeReferencia,
  MENSAJE_DE_ERROR_INTERNO,
  type ResultadoDeAccion,
} from '@/server/errores';
import { exigirLimite, type NombreDeLimite } from '@/server/limites';
import { registro } from '@/server/registro';

/**
 * Cliente de acciones (docs/07-arquitectura-y-stack.md, «El cliente de acciones»). Toda acción de
 * servidor se crea con `definirAccion`, que aplica siempre, en este orden:
 *
 * 1. Sesión: sin sesión válida, rechaza.
 * 2. Permiso: la acción declara la clave que exige.
 * 3. Validación: la entrada pasa por el esquema Zod de la acción.
 * 4. Servicio: recibe la entrada validada, el usuario y la transacción.
 * 5. Bitácora: el evento de éxito se escribe en la misma transacción del servicio; si no se puede
 *    escribir, la operación no se confirma. Los rechazos se registran como denegado o error.
 * 6. Respuesta: los datos, o un error tipificado con mensaje y código de referencia.
 */

// Mensajes de validación de Zod en español para los esquemas sin mensaje propio.
z.config(z.locales.es());

/** Usuario de la sesión. La tarea T1.4 agrega el alcance de cada permiso. */
export type ContextoDeUsuario = {
  id: string;
  nombre: string;
  rol: string | null;
  permisos: ReadonlySet<string>;
};

export type ClienteDeTransaccion = Prisma.TransactionClient;

/** Lo que la bitácora guarda de la operación (docs/04-modelo-de-datos.md, `EventoAuditoria`). */
export type DetalleDeEvento = {
  descripcion: string;
  entidadTipo?: string;
  entidadId?: string;
  entidadFolio?: string;
  /** Solo los campos que cambiaron, sin contraseñas ni secretos. */
  datosAntes?: Record<string, unknown>;
  datosDespues?: Record<string, unknown>;
};

export type ResultadoDeEvento = 'OK' | 'DENEGADO' | 'ERROR';

export type EventoDeBitacora = DetalleDeEvento & {
  fecha: Date;
  usuario: { id: string; nombre: string; rol: string | null } | null;
  modulo: string;
  accion: string;
  resultado: ResultadoDeEvento;
  ip: string | null;
  agenteUsuario: string | null;
};

/** Escribe un evento. Con `tx`, dentro de esa transacción. La tarea T1.6 la escribe en la base. */
export type Bitacora = {
  registrar(evento: EventoDeBitacora, tx?: ClienteDeTransaccion): Promise<void>;
};

export type ContextoDeServicio = {
  usuario: ContextoDeUsuario;
  /** Transacción de la acción: toda escritura del servicio va por aquí. */
  tx: ClienteDeTransaccion;
  /** Anota el evento que la bitácora guardará si la operación se confirma. */
  anotarEvento(detalle: DetalleDeEvento): void;
};

export type DefinicionDeAccion<E, S> = {
  /** Módulo y acción con que queda en la bitácora, por ejemplo `tarjetas` y `CAMBIO_ESTADO`. */
  modulo: string;
  accion: string;
  /** Descripción del evento si el servicio no anota uno propio. */
  descripcion: string;
  /** Clave de permiso que exige la acción (docs/03-roles-y-permisos.md). */
  permiso: string;
  esquema: z.ZodType<E>;
  servicio: (entrada: E, ctx: ContextoDeServicio) => Promise<S>;
  /** Límite de uso por usuario (docs/08-seguridad.md, sección 9). */
  limite?: NombreDeLimite;
};

export type DependenciasDelCliente = {
  obtenerSesion: () => Promise<ContextoDeUsuario | null>;
  obtenerOrigen: () => Promise<{ ip: string | null; agenteUsuario: string | null }>;
  bitacora: Bitacora;
  enTransaccion: <T>(trabajo: (tx: ClienteDeTransaccion) => Promise<T>) => Promise<T>;
  registro: Logger;
  exigirLimite: (nombre: NombreDeLimite, clave: string) => Promise<void>;
};

function erroresPorCampo(error: z.ZodError): Record<string, string[]> {
  const campos: Record<string, string[]> = {};
  for (const problema of error.issues) {
    const campo = problema.path.join('.') || 'formulario';
    (campos[campo] ??= []).push(problema.message);
  }
  return campos;
}

/** Crea `definirAccion` con sus dependencias. Las pruebas pasan las suyas. */
export function crearClienteDeAcciones(dependencias: DependenciasDelCliente) {
  return function definirAccion<E, S>(definicion: DefinicionDeAccion<E, S>) {
    const { modulo, accion } = definicion;

    return async function ejecutarAccion(entrada: unknown): Promise<ResultadoDeAccion<S>> {
      const origen = await dependencias.obtenerOrigen();
      let usuario: ContextoDeUsuario | null = null;

      const evento = (
        resultado: ResultadoDeEvento,
        detalle: DetalleDeEvento,
      ): EventoDeBitacora => ({
        ...detalle,
        fecha: new Date(),
        usuario: usuario && { id: usuario.id, nombre: usuario.nombre, rol: usuario.rol },
        modulo,
        accion,
        resultado,
        ...origen,
      });

      try {
        // 1. Sesión
        usuario = await dependencias.obtenerSesion();
        if (!usuario) throw new ErrorNoAutenticado();
        const conSesion = usuario;

        // 2. Permiso, y límite de uso si la acción lo declara
        if (!conSesion.permisos.has(definicion.permiso)) {
          throw new ErrorSinPermiso(definicion.permiso);
        }
        if (definicion.limite) await dependencias.exigirLimite(definicion.limite, conSesion.id);

        // 3. Validación
        const validacion = definicion.esquema.safeParse(entrada);
        if (!validacion.success) throw new ErrorDeValidacion(erroresPorCampo(validacion.error));

        // 4 y 5. Servicio y bitácora del éxito, en una sola transacción
        const datos = await dependencias.enTransaccion(async (tx) => {
          const anotados: DetalleDeEvento[] = [];
          const resultado = await definicion.servicio(validacion.data, {
            usuario: conSesion,
            tx,
            anotarEvento: (detalle) => anotados.push(detalle),
          });
          const detalles =
            anotados.length > 0 ? anotados : [{ descripcion: definicion.descripcion }];
          for (const detalle of detalles) {
            await dependencias.bitacora.registrar(evento('OK', detalle), tx);
          }
          return resultado;
        });

        // 6. Respuesta
        return { ok: true, datos };
      } catch (error) {
        // redirect() y notFound() de Next.js siguen su curso.
        unstable_rethrow(error);

        const codigo = generarCodigoDeReferencia();
        const conocido = error instanceof ErrorDeAplicacion ? error : null;
        const diagnostico = { codigo, modulo, accion, usuarioId: usuario?.id ?? null };

        if (conocido) {
          dependencias.registro.info(
            { ...diagnostico, tipo: conocido.tipo, detalle: conocido.message },
            'Acción rechazada',
          );
        } else {
          dependencias.registro.error(
            { ...diagnostico, err: error },
            'Error inesperado en una acción',
          );
        }

        // 5. Bitácora del rechazo, fuera de la transacción que no se confirmó.
        try {
          await dependencias.bitacora.registrar(
            evento(conocido?.enBitacora ?? 'ERROR', {
              descripcion: `${definicion.descripcion}: rechazada (${conocido?.tipo ?? 'ERROR_INTERNO'}, código ${codigo})`,
            }),
          );
        } catch (errorDeBitacora) {
          dependencias.registro.error(
            { ...diagnostico, err: errorDeBitacora },
            'No se pudo registrar el rechazo en la bitácora',
          );
        }

        // 6. Respuesta, sin detalles técnicos
        return {
          ok: false,
          error: conocido
            ? {
                tipo: conocido.tipo,
                mensaje: conocido.mensajeParaUsuario,
                codigo,
                ...(conocido instanceof ErrorDeValidacion ? { campos: conocido.campos } : {}),
              }
            : { tipo: 'ERROR_INTERNO', mensaje: MENSAJE_DE_ERROR_INTERNO, codigo },
        };
      }
    };
  };
}

/** IP y navegador de la petición. Detrás de Cloudflare, la IP real viene en `cf-connecting-ip`. */
async function origenDeLaPeticion() {
  const cabeceras = await headers();
  const ip =
    cabeceras.get('cf-connecting-ip') ??
    cabeceras.get('x-real-ip') ??
    cabeceras.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    null;
  return { ip, agenteUsuario: cabeceras.get('user-agent') };
}

/**
 * Hasta T1.6 la bitácora escribe cada evento en el registro del servidor. T1.6 la reemplaza por la
 * función que lo inserta en `evento_auditoria`, dentro de la transacción.
 */
const bitacoraEnElRegistro: Bitacora = {
  registrar(evento) {
    registro.info({ bitacora: evento }, 'Evento de bitácora');
    return Promise.resolve();
  },
};

/**
 * Cliente de la aplicación. Hasta T1.1 no hay sesión, así que toda acción se rechaza como «no
 * autenticado»; T1.1 y T1.4 entregan el usuario con sus permisos.
 */
export const definirAccion = crearClienteDeAcciones({
  obtenerSesion: () => Promise.resolve(null),
  obtenerOrigen: origenDeLaPeticion,
  bitacora: bitacoraEnElRegistro,
  enTransaccion: (trabajo) => db.$transaction(trabajo),
  registro,
  exigirLimite,
});

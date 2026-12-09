import { headers } from 'next/headers';
import { unstable_rethrow } from 'next/navigation';
import type { Logger } from 'pino';
import { z } from 'zod';

import type { Prisma } from '@/generated/prisma/client';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { db } from '@/server/db';
import {
  ErrorDeAplicacion,
  ErrorDeValidacion,
  ErrorNoAutenticado,
  ErrorSinPermiso,
  generarCodigoDeReferencia,
  MENSAJE_DE_ERROR_INTERNO,
  type ErrorDeRespuesta,
  type ResultadoDeAccion,
} from '@/server/errores';
import { exigirLimite, type NombreDeLimite } from '@/server/limites';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { registro } from '@/server/registro';
import { obtenerContextoDeUsuario } from '@/server/sesion';

/**
 * Cliente de acciones (docs/07-arquitectura-y-stack.md, «El cliente de acciones»). Toda acción de
 * servidor se crea con `definirAccion`, que aplica siempre, en este orden:
 *
 * 1. Sesión: sin sesión válida, rechaza.
 * 2. Permiso: la acción declara la clave que exige, o `SOBRE_SU_PROPIA_CUENTA` si cualquier usuario
 *    la usa solo sobre su propia cuenta.
 * 3. Validación: la entrada pasa por el esquema Zod de la acción.
 * 4. Servicio: recibe la entrada validada, el usuario y la transacción.
 * 5. Bitácora: el evento de éxito se escribe en la misma transacción del servicio; si no se puede
 *    escribir, la operación no se confirma. Los rechazos se registran como denegado o error.
 * 6. Respuesta: los datos, o un error tipificado con mensaje y código de referencia.
 *
 * Una acción puede declarar además `despues`: un trabajo que corre cuando la transacción ya se
 * confirmó, como generar sus documentos (O.4). Si falla, se registra y la respuesta sigue siendo la
 * de la operación, que ya quedó hecha.
 *
 * Un servicio que hace algo fuera de la base, como guardar un archivo en el almacén, anota con
 * `alDeshacer` cómo deshacerlo. Si la transacción no se confirma, el cliente lo deshace antes de
 * responder (docs/08-seguridad.md, «Archivos sueltos»).
 */

// Mensajes de validación de Zod en español para los esquemas sin mensaje propio.
z.config(z.locales.es());

export type { ContextoDeUsuario } from '@/server/permisos/contexto';

export type ClienteDeTransaccion = Prisma.TransactionClient;

/**
 * En lugar de una clave de permiso: cualquier usuario con sesión usa la acción, y solo sobre su
 * propia cuenta (por ejemplo, cerrar una de sus sesiones desde Mi cuenta). El servicio trabaja con
 * `ctx.usuario.id` y nunca con un usuario que venga en la entrada.
 */
export const SOBRE_SU_PROPIA_CUENTA = 'propia-cuenta' as const;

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

/** Escribe eventos en orden. Con `tx`, dentro de esa transacción; sin ella, en una propia. */
export type Bitacora = {
  registrar(eventos: readonly EventoDeBitacora[], tx?: ClienteDeTransaccion): Promise<void>;
};

export type ContextoDeServicio = {
  usuario: ContextoDeUsuario;
  /** Transacción de la acción: toda escritura del servicio va por aquí. */
  tx: ClienteDeTransaccion;
  /** Anota el evento que la bitácora guardará si la operación se confirma. */
  anotarEvento(detalle: DetalleDeEvento): void;
  /**
   * Anota cómo deshacer algo que el servicio hizo fuera de la base, como guardar un archivo en el
   * almacén, por si la transacción no se confirma. Se anota antes de hacerlo. Fuera del cliente de
   * acciones (pruebas, preparación de datos) puede faltar.
   */
  alDeshacer?(trabajo: () => Promise<void>): void;
};

export type DefinicionDeAccion<E, S> = {
  /** Módulo y acción con que queda en la bitácora, por ejemplo `tarjetas` y `CAMBIO_ESTADO`. */
  modulo: string;
  accion: string;
  /** Descripción del evento si el servicio no anota uno propio. */
  descripcion: string;
  /** Clave de permiso que exige la acción (docs/03-roles-y-permisos.md), o `SOBRE_SU_PROPIA_CUENTA`. */
  permiso: ClaveDePermiso | typeof SOBRE_SU_PROPIA_CUENTA;
  esquema: z.ZodType<E>;
  servicio: (entrada: E, ctx: ContextoDeServicio) => Promise<S>;
  /** Límite de uso por usuario (docs/08-seguridad.md, sección 9). */
  limite?: NombreDeLimite;
  /**
   * Tiempo máximo de la transacción, en milisegundos, para una acción que escribe muchos datos,
   * como una carga masiva. Sin él, rige el de Prisma: 5 segundos.
   */
  tiempoMaximo?: number;
  /**
   * Trabajo que sigue a la operación ya confirmada, fuera de su transacción, como generar sus
   * documentos (O.4). Escribe con sus propias transacciones y deja sus propios eventos. Si lanza un
   * error, el cliente lo registra y responde igual con los datos de la operación.
   */
  despues?: (datos: S) => Promise<void>;
};

export type OpcionesDeTransaccion = { tiempoMaximo?: number };

export type DependenciasDelCliente = {
  obtenerSesion: () => Promise<ContextoDeUsuario | null>;
  obtenerOrigen: () => Promise<{ ip: string | null; agenteUsuario: string | null }>;
  bitacora: Bitacora;
  enTransaccion: <T>(
    trabajo: (tx: ClienteDeTransaccion) => Promise<T>,
    opciones: OpcionesDeTransaccion,
  ) => Promise<T>;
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
      // Lo que hay que deshacer si la transacción no se confirma.
      const pendientesDeDeshacer: (() => Promise<void>)[] = [];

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
        if (
          definicion.permiso !== SOBRE_SU_PROPIA_CUENTA &&
          !conSesion.permisos.has(definicion.permiso)
        ) {
          throw new ErrorSinPermiso(definicion.permiso);
        }
        if (definicion.limite) await dependencias.exigirLimite(definicion.limite, conSesion.id);

        // 3. Validación
        const validacion = definicion.esquema.safeParse(entrada);
        if (!validacion.success) throw new ErrorDeValidacion(erroresPorCampo(validacion.error));

        // 4 y 5. Servicio y bitácora del éxito, en una sola transacción
        const datos = await dependencias.enTransaccion(
          async (tx) => {
            const anotados: DetalleDeEvento[] = [];
            const resultado = await definicion.servicio(validacion.data, {
              usuario: conSesion,
              tx,
              anotarEvento: (detalle) => anotados.push(detalle),
              alDeshacer: (trabajo) => pendientesDeDeshacer.push(trabajo),
            });
            const detalles =
              anotados.length > 0 ? anotados : [{ descripcion: definicion.descripcion }];
            await dependencias.bitacora.registrar(
              detalles.map((detalle) => evento('OK', detalle)),
              tx,
            );
            return resultado;
          },
          { tiempoMaximo: definicion.tiempoMaximo },
        );
        // Confirmada: lo que el servicio hizo fuera de la base se conserva.
        pendientesDeDeshacer.length = 0;

        // Lo que sigue a la operación confirmada: un fallo aquí no la deshace.
        if (definicion.despues) {
          try {
            await definicion.despues(datos);
          } catch (error) {
            dependencias.registro.error(
              {
                codigo: generarCodigoDeReferencia(),
                modulo,
                accion,
                usuarioId: conSesion.id,
                err: error,
              },
              'Error después de confirmar una acción',
            );
          }
        }

        // 6. Respuesta
        return { ok: true, datos };
      } catch (error) {
        // La transacción no se confirmó: se deshace, en orden inverso, lo que el servicio hizo fuera
        // de la base. Un fallo aquí se registra y no cambia la respuesta.
        for (const deshacer of pendientesDeDeshacer.splice(0).reverse()) {
          try {
            await deshacer();
          } catch (errorAlDeshacer) {
            dependencias.registro.error(
              { modulo, accion, usuarioId: usuario?.id ?? null, err: errorAlDeshacer },
              'No se pudo deshacer lo que hizo una acción que no se confirmó',
            );
          }
        }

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
          await dependencias.bitacora.registrar([
            evento(conocido?.enBitacora ?? 'ERROR', {
              descripcion: `${definicion.descripcion}: rechazada (${conocido?.tipo ?? 'ERROR_INTERNO'}, código ${codigo})`,
            }),
          ]);
        } catch (errorDeBitacora) {
          dependencias.registro.error(
            { ...diagnostico, err: errorDeBitacora },
            'No se pudo registrar el rechazo en la bitácora',
          );
        }

        // 6. Respuesta, sin detalles técnicos
        return respuestaDeRechazo(conocido, codigo);
      }
    };
  };
}

/** Respuesta de una acción rechazada: el mensaje para el usuario y el código de referencia. */
function respuestaDeRechazo(
  conocido: ErrorDeAplicacion | null,
  codigo: string,
): { ok: false; error: ErrorDeRespuesta } {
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

export type DefinicionDeAccionPublica<E, S> = {
  modulo: string;
  accion: string;
  esquema: z.ZodType<E>;
  servicio: (entrada: E) => Promise<S>;
};

/**
 * Acción pública: solo el ingreso y el cierre de sesión, que no pueden exigir una sesión válida.
 * Valida con Zod y responde igual que las demás acciones. Sus eventos no van a la bitácora sino al
 * registro de accesos, que escribe src/server/acceso.ts.
 */
export function crearAccionPublica(dependencias: Pick<DependenciasDelCliente, 'registro'>) {
  return function definirAccionPublica<E, S>(definicion: DefinicionDeAccionPublica<E, S>) {
    return async function ejecutarAccionPublica(entrada: unknown): Promise<ResultadoDeAccion<S>> {
      try {
        const validacion = definicion.esquema.safeParse(entrada);
        if (!validacion.success) throw new ErrorDeValidacion(erroresPorCampo(validacion.error));
        return { ok: true, datos: await definicion.servicio(validacion.data) };
      } catch (error) {
        // redirect() de Next.js sigue su curso.
        unstable_rethrow(error);

        const codigo = generarCodigoDeReferencia();
        const conocido = error instanceof ErrorDeAplicacion ? error : null;
        const diagnostico = { codigo, modulo: definicion.modulo, accion: definicion.accion };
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
        return respuestaDeRechazo(conocido, codigo);
      }
    };
  };
}

/**
 * IP y navegador de la petición. La IP sale solo de `X-Real-IP`, que el nginx del servidor fija con
 * la dirección de quien se conecta: las demás cabeceras las puede inventar cualquier visitante.
 */
async function origenDeLaPeticion() {
  const cabeceras = await headers();
  return { ip: cabeceras.get('x-real-ip'), agenteUsuario: cabeceras.get('user-agent') };
}

/** Transacción de Prisma con el plazo que declara la acción, o el de Prisma si no declara uno. */
export const transaccionDeLaAplicacion: DependenciasDelCliente['enTransaccion'] = (
  trabajo,
  { tiempoMaximo },
) => db.$transaction(trabajo, tiempoMaximo === undefined ? undefined : { timeout: tiempoMaximo });

/** Cliente de la aplicación. */
export const definirAccion = crearClienteDeAcciones({
  obtenerSesion: obtenerContextoDeUsuario,
  obtenerOrigen: origenDeLaPeticion,
  bitacora: bitacoraDeLaAplicacion,
  enTransaccion: transaccionDeLaAplicacion,
  registro,
  exigirLimite,
});

/** Acciones públicas de la aplicación: el ingreso y el cierre de sesión. */
export const definirAccionPublica = crearAccionPublica({ registro });

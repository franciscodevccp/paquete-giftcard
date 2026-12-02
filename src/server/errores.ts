import { randomInt } from 'node:crypto';

/**
 * Errores tipificados (docs/07-arquitectura-y-stack.md, «El cliente de acciones», y
 * docs/08-seguridad.md, sección 11).
 *
 * Un servicio o una verificación lanza uno de estos errores, y el cliente de acciones lo convierte
 * en una respuesta con un mensaje para el usuario y en un evento de bitácora. Cualquier otro error
 * es inesperado: el usuario ve un mensaje breve con un código de referencia, y el detalle queda
 * solo en el registro del servidor.
 */

export type TipoDeError =
  | 'NO_AUTENTICADO'
  | 'SIN_PERMISO'
  | 'NO_ENCONTRADO'
  | 'VALIDACION'
  | 'REGLA_DE_NEGOCIO'
  | 'CONFLICTO'
  | 'LIMITE_EXCEDIDO'
  | 'ERROR_INTERNO';

/** Cómo queda el rechazo en la bitácora: por seguridad es «denegado»; lo demás, «error». */
export type ResultadoEnBitacora = 'DENEGADO' | 'ERROR';

/** Error que la persona puede entender y corregir. `message` lleva el detalle para el registro. */
export abstract class ErrorDeAplicacion extends Error {
  abstract readonly tipo: Exclude<TipoDeError, 'ERROR_INTERNO'>;
  abstract readonly enBitacora: ResultadoEnBitacora;

  constructor(
    readonly mensajeParaUsuario: string,
    detalle?: string,
  ) {
    super(detalle ?? mensajeParaUsuario);
    this.name = new.target.name;
  }
}

export class ErrorNoAutenticado extends ErrorDeAplicacion {
  readonly tipo = 'NO_AUTENTICADO';
  readonly enBitacora = 'DENEGADO';

  constructor() {
    super('Su sesión terminó. Vuelva a ingresar para continuar.', 'Acción sin sesión válida');
  }
}

/**
 * Ingreso rechazado (docs/08-seguridad.md, sección 1): correo o contraseña incorrectos, o cuenta
 * bloqueada o inactiva. El mensaje es siempre el mismo, para no revelar qué cuentas existen ni
 * cuál de los dos datos falló.
 */
export class ErrorDeIngresoRechazado extends ErrorDeAplicacion {
  readonly tipo = 'NO_AUTENTICADO';
  readonly enBitacora = 'DENEGADO';

  constructor(motivo: string) {
    super('Correo o contraseña incorrectos.', `Ingreso rechazado: ${motivo}`);
  }
}

export class ErrorSinPermiso extends ErrorDeAplicacion {
  readonly tipo = 'SIN_PERMISO';
  readonly enBitacora = 'DENEGADO';

  constructor(readonly permiso: string) {
    super('No tiene permiso para esta acción.', `Falta el permiso ${permiso}`);
  }
}

/** Registro inexistente o fuera del alcance del usuario: la respuesta no revela cuál de los dos. */
export class ErrorNoEncontrado extends ErrorDeAplicacion {
  readonly tipo = 'NO_ENCONTRADO';
  readonly enBitacora = 'DENEGADO';

  constructor(detalle?: string) {
    super('No encontramos lo que busca.', detalle);
  }
}

export class ErrorDeValidacion extends ErrorDeAplicacion {
  readonly tipo = 'VALIDACION';
  readonly enBitacora = 'ERROR';

  constructor(readonly campos: Record<string, string[]>) {
    super('Revise los datos marcados.', `Entrada inválida en: ${Object.keys(campos).join(', ')}`);
  }
}

/** Regla de negocio que impide la operación. El mensaje dice qué pasó y qué hacer. */
export class ErrorDeNegocio extends ErrorDeAplicacion {
  readonly tipo = 'REGLA_DE_NEGOCIO';
  readonly enBitacora = 'ERROR';
}

/** Otra persona cambió el registro (su `version`) mientras este usuario trabajaba. */
export class ErrorDeConflicto extends ErrorDeAplicacion {
  readonly tipo = 'CONFLICTO';
  readonly enBitacora = 'ERROR';

  constructor(detalle?: string) {
    super(
      'Otra persona modificó este registro mientras usted trabajaba. Recargue la página e intente de nuevo.',
      detalle,
    );
  }
}

export class ErrorLimiteExcedido extends ErrorDeAplicacion {
  readonly tipo = 'LIMITE_EXCEDIDO';
  readonly enBitacora = 'DENEGADO';

  constructor(readonly msAntesDeReintentar: number) {
    const minutos = Math.max(1, Math.ceil(msAntesDeReintentar / 60_000));
    super(
      `Hizo demasiadas solicitudes. Espere ${minutos === 1 ? '1 minuto' : `${minutos} minutos`} e intente de nuevo.`,
    );
  }
}

export const MENSAJE_DE_ERROR_INTERNO =
  'Ocurrió un error inesperado. Si se repite, escriba a soporte e indique el código de referencia.';

/** Sin letras ni números que se confundan al dictarlos (0 y O, 1, I y L). */
const ALFABETO_DE_CODIGOS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Código de referencia de 8 caracteres: lo ve el usuario y aparece en el registro del servidor. */
export function generarCodigoDeReferencia(): string {
  let codigo = '';
  for (let i = 0; i < 8; i++) {
    codigo += ALFABETO_DE_CODIGOS.charAt(randomInt(ALFABETO_DE_CODIGOS.length));
  }
  return codigo;
}

export type ErrorDeRespuesta = {
  tipo: TipoDeError;
  /** Mensaje para el usuario, en español claro y sin detalles técnicos. */
  mensaje: string;
  /** Código de referencia para soporte. */
  codigo: string;
  /** Errores de validación de cada campo. */
  campos?: Record<string, string[]>;
};

/** Respuesta de toda acción de servidor. */
export type ResultadoDeAccion<T> = { ok: true; datos: T } | { ok: false; error: ErrorDeRespuesta };

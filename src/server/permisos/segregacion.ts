import { ErrorDeNegocio } from '@/server/errores';

/**
 * Segregación de funciones (docs/03-roles-y-permisos.md, «Segregación de funciones»): reglas fijas
 * que ningún rol puede saltarse. Las aplica cada servicio antes de cambiar datos:
 *
 * 1. Quien creó o envió una rendición no la revisa ni la aprueba (T5.2).
 * 2. Una misma persona no aprueba dos niveles de la misma rendición, salvo el parámetro
 *    `revision.permite_mismo_aprobador_en_niveles` (T5.2).
 * 3. Nadie cambia sus propios roles, ni los permisos de un rol que tiene vigente (T1.4), ni se
 *    desbloquea a sí mismo (T1.5). Tampoco se bloquea ni se desactiva a sí mismo (supuesto, T1.5).
 * 4. Nadie edita ni borra la bitácora: lo garantiza la base de datos (T1.6).
 */

export const NO_CAMBIA_SUS_ROLES =
  'No puede cambiar sus propios roles. Pídaselo a otra persona que administre la plataforma.';

export const NO_SE_DESBLOQUEA_A_SI_MISMO =
  'No puede desbloquear su propia cuenta. Pídaselo a otra persona que administre la plataforma.';

export const NO_SE_BLOQUEA_A_SI_MISMO = 'No puede bloquear su propia cuenta.';

export const NO_SE_DESACTIVA_A_SI_MISMO = 'No puede desactivar su propia cuenta.';

export const NO_CAMBIA_UN_ROL_QUE_TIENE =
  'No puede cambiar un rol que usted tiene asignado. Pídaselo a otra persona que administre la plataforma.';

/** Regla 1: quien creó o envió una rendición no la revisa ni la aprueba. */
export function exigirQueNoSeaAutor(
  usuarioId: string,
  rendicion: { creadaPorId: string | null; enviadaPorId: string | null },
): void {
  if (usuarioId === rendicion.creadaPorId || usuarioId === rendicion.enviadaPorId) {
    throw new ErrorDeNegocio('No puede revisar ni aprobar una rendición que usted creó o envió.');
  }
}

/** Regla 2: una misma persona no aprueba dos niveles de la misma rendición, salvo el parámetro. */
export function exigirOtroAprobador(
  usuarioId: string,
  aprobadoresDeOtrosNiveles: readonly string[],
  permiteMismoAprobador: boolean,
): void {
  if (!permiteMismoAprobador && aprobadoresDeOtrosNiveles.includes(usuarioId)) {
    throw new ErrorDeNegocio(
      'Usted ya aprobó otro nivel de esta rendición. Este nivel debe aprobarlo otra persona.',
    );
  }
}

/**
 * Regla 3: la persona afectada debe ser otra. `mensaje` dice qué no puede hacer sobre sí misma, por
 * ejemplo `NO_CAMBIA_SUS_ROLES`.
 */
export function exigirOtraPersona(usuarioId: string, afectadoId: string, mensaje: string): void {
  if (usuarioId === afectadoId) throw new ErrorDeNegocio(mensaje);
}

/** Regla 3: nadie cambia un rol que tiene vigente, porque se daría permisos a sí mismo. */
export function exigirQueNoTengaElRol(tieneElRol: boolean): void {
  if (tieneElRol) throw new ErrorDeNegocio(NO_CAMBIA_UN_ROL_QUE_TIENE);
}

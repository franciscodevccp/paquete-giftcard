import type { BetterAuthOptions } from 'better-auth';

/**
 * Opciones de Better Auth que definen sus tablas (`user`, `session`, `account`, `verification`).
 * Las usan la configuración de src/server/auth.ts y la generación del esquema
 * (scripts/esquema-de-auth.ts), para que ambas describan las mismas columnas.
 *
 * Los campos propios del usuario (docs/04-modelo-de-datos.md, «Campos adicionales de `user`») se
 * declaran aquí con `input: false`: Better Auth nunca los acepta desde una petición. Los escriben
 * solo los servicios de la plataforma.
 */
export const opcionesDeEsquemaDeAuth = {
  user: {
    additionalFields: {
      /** ACTIVO, BLOQUEADO (por el administrador, T1.5) o INACTIVO. */
      estado: {
        type: ['ACTIVO', 'BLOQUEADO', 'INACTIVO'],
        required: true,
        defaultValue: 'ACTIVO',
        input: false,
      },
      /** Ingresos fallidos seguidos. Vuelve a cero al ingresar o al bloquearse la cuenta. */
      intentosFallidos: {
        type: 'number',
        required: true,
        defaultValue: 0,
        input: false,
        returned: false,
      },
      /** Fin del bloqueo temporal por intentos fallidos. */
      bloqueadoHasta: { type: 'date', required: false, input: false, returned: false },
      /** Último ingreso correcto. */
      ultimoAccesoEn: { type: 'date', required: false, input: false },
      /** Debe cambiar su contraseña antes de usar la plataforma (T1.2). */
      debeCambiarClave: { type: 'boolean', required: true, defaultValue: false, input: false },
      /** Cargo del funcionario (T1.5). */
      cargo: { type: 'string', required: false, input: false },
      /**
       * Unidad principal: fija el alcance del usuario y es la que muestra la barra superior (T1.5).
       * El tipo UUID y la relación con la unidad se agregan en prisma/schema.prisma.
       */
      unidadPrincipalId: { type: 'string', required: true, input: false },
      /** Cuenta de demostración: nadie la modifica (docs/08-seguridad.md, sección 12). */
      esCuentaDemo: { type: 'boolean', required: true, defaultValue: false, input: false },
      /** Concurrencia: cada edición y cada cambio de estado la compara y la aumenta (T1.5). */
      version: { type: 'number', required: true, defaultValue: 0, input: false, returned: false },
    },
  },
  advanced: {
    // Identificadores UUID: los genera la base, no Better Auth.
    database: { generateId: 'uuid' },
  },
} satisfies BetterAuthOptions;

/** Estados de una cuenta de usuario. */
export type EstadoDeUsuario = 'ACTIVO' | 'BLOQUEADO' | 'INACTIVO';

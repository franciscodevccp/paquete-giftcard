import { z } from 'zod';

import { LARGO_MAXIMO_DE_CLAVE, validarMotivo } from './validaciones';

/**
 * Usuarios (B.1, B.3, B.7, B.8; docs/03-roles-y-permisos.md, «Ciclo de vida del usuario»).
 * Esquemas compartidos entre los formularios y las acciones. Los largos del nombre y del cargo son
 * supuestos: las bases no los fijan (docs/04-modelo-de-datos.md).
 */

export const LARGO_MAXIMO_DE_NOMBRE_DE_USUARIO = 150;
export const LARGO_MAXIMO_DE_CARGO = 100;
export const LARGO_MAXIMO_DE_CORREO = 254;

export const ESTADOS_DE_USUARIO = ['ACTIVO', 'BLOQUEADO', 'INACTIVO'] as const;

export type EstadoDeUsuario = (typeof ESTADOS_DE_USUARIO)[number];

export const NOMBRES_DE_ESTADO_DE_USUARIO: Record<EstadoDeUsuario, string> = {
  ACTIVO: 'Activo',
  BLOQUEADO: 'Bloqueado',
  INACTIVO: 'Desactivado',
};

export const nombreDeUsuario = z
  .string()
  .trim()
  .min(3, 'Ingrese un nombre de al menos 3 caracteres.')
  .max(
    LARGO_MAXIMO_DE_NOMBRE_DE_USUARIO,
    `El nombre puede tener hasta ${LARGO_MAXIMO_DE_NOMBRE_DE_USUARIO} caracteres.`,
  );

export const correoDeUsuario = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Ingrese el correo.')
  .max(LARGO_MAXIMO_DE_CORREO, `El correo puede tener hasta ${LARGO_MAXIMO_DE_CORREO} caracteres.`)
  .pipe(z.email('Ingrese un correo válido.'));

/** Opcional: un texto vacío queda como «sin cargo». */
export const cargoDeUsuario = z
  .string()
  .trim()
  .max(LARGO_MAXIMO_DE_CARGO, `El cargo puede tener hasta ${LARGO_MAXIMO_DE_CARGO} caracteres.`);

const unidadPrincipalId = z.uuid('Elija la unidad principal.');

const version = z.number().int().min(0);

const motivo = z
  .string()
  .trim()
  .superRefine((texto, contexto) => {
    const problema = validarMotivo(texto);
    if (problema) contexto.addIssue({ code: 'custom', message: problema });
  });

export const esquemaDeUsuarioNuevo = z.object({
  nombre: nombreDeUsuario,
  correo: correoDeUsuario,
  cargo: cargoDeUsuario,
  unidadPrincipalId,
  /** Contraseña temporal. La política la revisa el servidor, que conoce el largo mínimo vigente. */
  clave: z
    .string()
    .min(1, 'Ingrese la contraseña temporal.')
    .max(
      LARGO_MAXIMO_DE_CLAVE,
      `La contraseña puede tener hasta ${LARGO_MAXIMO_DE_CLAVE} caracteres.`,
    ),
});

export type UsuarioNuevo = z.output<typeof esquemaDeUsuarioNuevo>;

export const esquemaDeEdicionDeUsuario = z.object({
  id: z.uuid(),
  version,
  nombre: nombreDeUsuario,
  correo: correoDeUsuario,
  cargo: cargoDeUsuario,
  unidadPrincipalId,
});

export type EdicionDeUsuario = z.output<typeof esquemaDeEdicionDeUsuario>;

/** Bloquear y desactivar piden motivo. */
export const esquemaDeCambioConMotivo = z.object({ id: z.uuid(), version, motivo });

export type CambioConMotivo = z.output<typeof esquemaDeCambioConMotivo>;

/** Desbloquear y reactivar. */
export const esquemaDeCambioDeEstadoDeUsuario = z.object({ id: z.uuid(), version });

export type CambioDeEstadoDeUsuario = z.output<typeof esquemaDeCambioDeEstadoDeUsuario>;

/** Forzar el cambio de contraseña, enviar el enlace para restablecerla y cerrar sesiones. */
export const esquemaDeUsuarioElegido = z.object({ id: z.uuid() });

export type UsuarioElegido = z.output<typeof esquemaDeUsuarioElegido>;

/** Una sesión propia, para cerrarla desde Mi cuenta. */
export const esquemaDeSesionPropia = z.object({ id: z.uuid() });

export type SesionPropia = z.output<typeof esquemaDeSesionPropia>;

/** Bloqueo vigente: el manual (estado) o el automático por intentos fallidos (hasta una hora). */
export function estaBloqueado(
  usuario: { estado: string; bloqueadoHasta: Date | null },
  ahora: Date,
): boolean {
  return (
    usuario.estado === 'BLOQUEADO' ||
    (usuario.bloqueadoHasta !== null && usuario.bloqueadoHasta > ahora)
  );
}

const NAVEGADORES: readonly [RegExp, string][] = [
  [/Edg(e|A|iOS)?\//, 'Edge'],
  [/OPR\/|Opera/, 'Opera'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];

const SISTEMAS: readonly [RegExp, string][] = [
  [/iPhone|iPad|iPod/, 'iPhone o iPad'],
  [/Android/, 'Android'],
  [/Windows/, 'Windows'],
  [/Mac OS X|Macintosh/, 'Mac'],
  [/Linux/, 'Linux'],
];

/** Navegador y sistema de una sesión, en palabras: «Chrome en Windows». */
export function describirNavegador(agente: string | null): string {
  if (!agente) return 'Navegador desconocido';
  const navegador = NAVEGADORES.find(([patron]) => patron.test(agente))?.[1];
  const sistema = SISTEMAS.find(([patron]) => patron.test(agente))?.[1];
  if (navegador && sistema) return `${navegador} en ${sistema}`;
  return navegador ?? sistema ?? 'Navegador desconocido';
}

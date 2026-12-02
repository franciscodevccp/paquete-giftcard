import type { ClaveDePermiso } from './catalogo';

/**
 * Usuario de la sesión, con lo que puede hacer y dónde (docs/03-roles-y-permisos.md, «Modelo»). Lo
 * entrega src/server/sesion.ts una vez por petición. Hasta que T1.4 asigne roles, nadie tiene
 * permisos ni alcance.
 */
export type ContextoDeUsuario = {
  id: string;
  nombre: string;
  rol: string | null;
  permisos: ReadonlySet<string>;
  /**
   * Alcance de cada permiso: las rutas de las unidades donde el usuario lo ejerce. Cada ruta
   * incluye a todas las unidades que dependen de ella (`/nac/` es todo el país).
   */
  alcances: ReadonlyMap<ClaveDePermiso, readonly string[]>;
};

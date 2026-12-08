import type { Prisma } from '@/generated/prisma/client';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { unidadesEnAlcance } from '@/server/permisos/verificar';

/**
 * Tarjetas que el usuario ve con el permiso (docs/03-roles-y-permisos.md, «Reglas de alcance»): las
 * que custodia hoy una unidad de su alcance y las que una de esas unidades custodió antes, es decir,
 * las que salieron de ella con un movimiento (desde T3.1, el traspaso de custodia). Así la unidad de
 * origen no pierde la trazabilidad. Ver una tarjeta no permite actuar sobre ella: cada acción exige
 * el alcance sobre la unidad que la custodia.
 */
export function tarjetasVisibles(
  usuario: ContextoDeUsuario,
  permiso: ClaveDePermiso,
): Prisma.TarjetaWhereInput {
  const alcance = unidadesEnAlcance(usuario, permiso);
  return {
    OR: [{ unidadCustodia: alcance }, { movimientos: { some: { unidadOrigen: alcance } } }],
  };
}

import type { Prisma } from '@/generated/prisma/client';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { unidadesEnAlcance } from '@/server/permisos/verificar';

import { tarjetasVisibles } from './visibilidad-de-tarjetas';

/**
 * Documentos que el usuario ve con el permiso (RN-103; docs/03-roles-y-permisos.md, «Reglas de
 * alcance»), con el mismo criterio con que el servicio entrega uno (`exigirDocumentoParaEntregar`,
 * en src/server/servicios/documentos.ts): el que genera la plataforma, si la unidad de origen o la de
 * destino de su asignación o su traspaso está en el alcance; el cargado en una tarjeta, si el usuario
 * ve la tarjeta, también desde una unidad que la custodió antes, y el archivo original de un lote, si
 * la unidad del lote está en el alcance. Es un filtro de la consulta, nunca de la memoria.
 */
export function documentosVisibles(
  usuario: ContextoDeUsuario,
  permiso: ClaveDePermiso,
): Prisma.DocumentoWhereInput {
  const alcance = unidadesEnAlcance(usuario, permiso);
  const delRegistro = { OR: [{ unidadOrigen: alcance }, { unidadDestino: alcance }] };
  return {
    OR: [
      { plantilla: { not: null }, asignacion: delRegistro },
      { plantilla: { not: null }, traspaso: delRegistro },
      { plantilla: null, tarjeta: tarjetasVisibles(usuario, permiso) },
      { plantilla: null, tarjetaId: null, loteCarga: { unidad: alcance } },
    ],
  };
}

/**
 * Expediente de las tarjetas que cumplen la condición (T8.1): los documentos cargados en ellas, los
 * de sus asignaciones y sus traspasos de custodia, y el archivo original de su lote de carga. Cada
 * documento conserva el alcance de su registro: se combina con `documentosVisibles`.
 */
export function documentosDeLasTarjetas(
  tarjeta: Prisma.TarjetaWhereInput,
): Prisma.DocumentoWhereInput {
  return {
    OR: [
      { tarjeta },
      { asignacion: { tarjetas: { some: { tarjeta } } } },
      { traspaso: { tarjetas: { some: { tarjeta } } } },
      { loteCarga: { tarjetas: { some: tarjeta } } },
    ],
  };
}

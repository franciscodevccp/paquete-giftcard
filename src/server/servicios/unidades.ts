import { Prisma, type UnidadOrganizacional } from '@/generated/prisma/client';
import { CODIGOS_DE_REGION, nombreDeDireccionRegional, type CodigoDeRegion } from '@/lib/regiones';
import {
  NOMBRES_DE_TIPO,
  rutaHija,
  SUPERIORES_PERMITIDOS,
  type CambioDeEstado,
  type EdicionDeUnidad,
  type TipoDeUnidad,
  type UnidadNueva,
} from '@/lib/unidades';
import type { ContextoDeServicio } from '@/server/acciones/cliente';
import {
  ErrorDeConflicto,
  ErrorDeNegocio,
  ErrorDeValidacion,
  ErrorNoEncontrado,
} from '@/server/errores';
import { vigentesEn } from '@/server/permisos/contexto';
import { exigirAlcance } from '@/server/permisos/verificar';

/**
 * Unidades organizacionales (J.9; docs/03-roles-y-permisos.md, «Unidades organizacionales»).
 *
 * - Árbol: Dirección Nacional, direcciones regionales y, bajo ellas, residencias y programas.
 * - `ruta` es la ruta materializada (`/nac/r08/rf-012/`): cambiar un código la actualiza en todas
 *   las unidades que dependen de esa.
 * - Una unidad no se borra: se desactiva, y deja de aparecer para operaciones nuevas.
 * - Toda operación exige el permiso `admin.unidades` (lo aplica la acción) y que la unidad esté
 *   dentro del alcance del usuario.
 */

const PERMISO = 'admin.unidades';

type Cliente = Prisma.TransactionClient;

/** Unidad lista para insertar, ya validada. */
export type UnidadPorCrear = {
  tipo: TipoDeUnidad;
  codigo: string;
  nombre: string;
  regionCodigo?: CodigoDeRegion | null;
};

function esCodigoRepetido(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    JSON.stringify(error.meta ?? {}).includes('codigo')
  );
}

/** Problema de lugar en el árbol de una unidad nueva bajo `superior`, o null si está bien. */
export function problemaDeLugar(
  tipo: TipoDeUnidad,
  superior: Pick<UnidadOrganizacional, 'tipo' | 'activa'>,
): string | null {
  if (!superior.activa) return 'La unidad superior está desactivada. Elija una unidad activa.';
  const permitidos = SUPERIORES_PERMITIDOS[tipo];
  if (permitidos.includes(superior.tipo)) return null;
  const lista = permitidos.map((permitido) => NOMBRES_DE_TIPO[permitido]).join(' o ');
  return `Una unidad de tipo ${NOMBRES_DE_TIPO[tipo]} debe depender de ${lista || 'ninguna'}.`;
}

/**
 * Inserta una unidad bajo `superior`, que ya pasó las validaciones de lugar y de alcance. La región
 * es la de la unidad superior, salvo en una dirección regional. Una región con dirección regional o
 * un código repetido se informan como error del campo.
 */
export async function insertarUnidad(
  tx: Cliente,
  datos: UnidadPorCrear,
  superior: Pick<UnidadOrganizacional, 'id' | 'ruta' | 'regionCodigo'>,
  creadoPorId: string | null,
): Promise<UnidadOrganizacional> {
  const regionCodigo =
    datos.tipo === 'DIRECCION_REGIONAL' ? (datos.regionCodigo ?? null) : superior.regionCodigo;

  if (datos.tipo === 'DIRECCION_REGIONAL' && regionCodigo) {
    const existente = await tx.unidadOrganizacional.findFirst({
      where: { tipo: 'DIRECCION_REGIONAL', regionCodigo },
      select: { nombre: true },
    });
    if (existente) {
      throw new ErrorDeValidacion({
        regionCodigo: [`La región ya tiene su dirección regional: ${existente.nombre}.`],
      });
    }
  }
  if (await tx.unidadOrganizacional.findUnique({ where: { codigo: datos.codigo } })) {
    throw new ErrorDeValidacion({ codigo: ['Ya existe una unidad con este código.'] });
  }

  try {
    return await tx.unidadOrganizacional.create({
      data: {
        tipo: datos.tipo,
        codigo: datos.codigo,
        nombre: datos.nombre,
        padreId: superior.id,
        regionCodigo,
        ruta: rutaHija(superior.ruta, datos.codigo),
        creadoPorId,
      },
    });
  } catch (error) {
    if (esCodigoRepetido(error)) {
      throw new ErrorDeValidacion({ codigo: ['Ya existe una unidad con este código.'] });
    }
    throw error;
  }
}

/** Unidad por su identificador, dentro del alcance del usuario. Si no, «no encontrado». */
async function unidadEnAlcance(ctx: ContextoDeServicio, id: string): Promise<UnidadOrganizacional> {
  const unidad = await ctx.tx.unidadOrganizacional.findUnique({ where: { id } });
  if (!unidad) throw new ErrorNoEncontrado(`Unidad ${id} inexistente`);
  exigirAlcance(ctx.usuario, PERMISO, unidad.ruta);
  return unidad;
}

export async function crearUnidad(
  entrada: UnidadNueva,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  const superior = await unidadEnAlcance(ctx, entrada.padreId);
  const problema = problemaDeLugar(entrada.tipo, superior);
  if (problema) throw new ErrorDeValidacion({ padreId: [problema] });

  const unidad = await insertarUnidad(ctx.tx, entrada, superior, ctx.usuario.id);
  ctx.anotarEvento({
    descripcion: `Creó la unidad «${unidad.nombre}» (${unidad.codigo})`,
    entidadTipo: 'UnidadOrganizacional',
    entidadId: unidad.id,
    entidadFolio: unidad.codigo,
    datosDespues: {
      tipo: unidad.tipo,
      codigo: unidad.codigo,
      nombre: unidad.nombre,
      unidadSuperior: superior.codigo,
      regionCodigo: unidad.regionCodigo,
    },
  });
  return { id: unidad.id };
}

/**
 * Cambia el código o el nombre. Un código nuevo cambia la ruta de la unidad y la de todas las que
 * dependen de ella, en la misma transacción.
 */
export async function editarUnidad(
  entrada: EdicionDeUnidad,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  const unidad = await unidadEnAlcance(ctx, entrada.id);
  const cambios: Record<string, { antes: string; despues: string }> = {};
  if (entrada.codigo !== unidad.codigo)
    cambios.codigo = { antes: unidad.codigo, despues: entrada.codigo };
  if (entrada.nombre !== unidad.nombre)
    cambios.nombre = { antes: unidad.nombre, despues: entrada.nombre };
  if (Object.keys(cambios).length === 0) return { id: unidad.id };

  let rutaNueva = unidad.ruta;
  if (cambios.codigo) {
    if (await ctx.tx.unidadOrganizacional.findUnique({ where: { codigo: entrada.codigo } })) {
      throw new ErrorDeValidacion({ codigo: ['Ya existe una unidad con este código.'] });
    }
    const rutaSuperior = unidad.ruta.slice(0, unidad.ruta.length - unidad.codigo.length - 1);
    rutaNueva = rutaHija(rutaSuperior, entrada.codigo);
  }

  const { count } = await ctx.tx.unidadOrganizacional.updateMany({
    where: { id: unidad.id, version: entrada.version },
    data: {
      codigo: entrada.codigo,
      nombre: entrada.nombre,
      ruta: rutaNueva,
      version: { increment: 1 },
    },
  });
  if (count === 0) throw new ErrorDeConflicto(`Unidad ${unidad.id}, versión ${entrada.version}`);

  if (rutaNueva !== unidad.ruta) {
    const dependientes = await ctx.tx.unidadOrganizacional.findMany({
      where: { ruta: { startsWith: unidad.ruta }, id: { not: unidad.id } },
      select: { id: true, ruta: true },
    });
    for (const dependiente of dependientes) {
      await ctx.tx.unidadOrganizacional.update({
        where: { id: dependiente.id },
        data: { ruta: rutaNueva + dependiente.ruta.slice(unidad.ruta.length) },
      });
    }
  }

  ctx.anotarEvento({
    descripcion: `Editó la unidad «${entrada.nombre}» (${entrada.codigo})`,
    entidadTipo: 'UnidadOrganizacional',
    entidadId: unidad.id,
    entidadFolio: entrada.codigo,
    datosAntes: Object.fromEntries(Object.entries(cambios).map(([campo, v]) => [campo, v.antes])),
    datosDespues: Object.fromEntries(
      Object.entries(cambios).map(([campo, v]) => [campo, v.despues]),
    ),
  });
  return { id: unidad.id };
}

/**
 * Desactiva o reactiva una unidad. No se desactiva la Dirección Nacional, ni una unidad con unidades
 * o centros de responsabilidad activos: primero se desactivan esos. Para reactivar, la unidad
 * superior debe estar activa.
 */
export async function cambiarEstadoDeUnidad(
  entrada: CambioDeEstado,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  const unidad = await unidadEnAlcance(ctx, entrada.id);
  if (unidad.activa === entrada.activa) return { id: unidad.id };

  if (!entrada.activa) {
    if (unidad.tipo === 'NACIONAL') {
      throw new ErrorDeNegocio('La Dirección Nacional no se puede desactivar.');
    }
    const hijasActivas = await ctx.tx.unidadOrganizacional.count({
      where: { padreId: unidad.id, activa: true },
    });
    if (hijasActivas > 0) {
      throw new ErrorDeNegocio(
        hijasActivas === 1
          ? 'Tiene 1 unidad activa que depende de ella. Desactívela primero.'
          : `Tiene ${hijasActivas} unidades activas que dependen de ella. Desactívelas primero.`,
      );
    }
    const centrosActivos = await ctx.tx.centroResponsabilidad.count({
      where: { unidadId: unidad.id, activo: true },
    });
    if (centrosActivos > 0) {
      throw new ErrorDeNegocio(
        centrosActivos === 1
          ? 'Tiene 1 centro de responsabilidad activo. Desactívelo primero.'
          : `Tiene ${centrosActivos} centros de responsabilidad activos. Desactívelos primero.`,
      );
    }
    // Usuarios que la tienen como unidad principal y no están desactivados (T1.5).
    const usuariosActivos = await ctx.tx.user.count({
      where: { unidadPrincipalId: unidad.id, estado: { not: 'INACTIVO' } },
    });
    if (usuariosActivos > 0) {
      throw new ErrorDeNegocio(
        usuariosActivos === 1
          ? 'Tiene 1 usuario activo. Cámbiele la unidad principal o desactívelo primero.'
          : `Tiene ${usuariosActivos} usuarios activos. Cámbieles la unidad principal o desactívelos primero.`,
      );
    }
    const rolesVigentes = await ctx.tx.usuarioRol.count({
      where: { AND: [{ unidadId: unidad.id }, vigentesEn(new Date())] },
    });
    if (rolesVigentes > 0) {
      throw new ErrorDeNegocio(
        rolesVigentes === 1
          ? 'Hay 1 rol vigente con alcance en ella. Quítelo primero.'
          : `Hay ${rolesVigentes} roles vigentes con alcance en ella. Quítelos primero.`,
      );
    }
    // Tarjetas que custodia y que no están en un estado final (RN-13, T2.2).
    const tarjetasVigentes = await ctx.tx.tarjeta.count({
      where: { unidadCustodiaId: unidad.id, estado: { notIn: ['ANULADA', 'CERRADA'] } },
    });
    if (tarjetasVigentes > 0) {
      throw new ErrorDeNegocio(
        tarjetasVigentes === 1
          ? 'Custodia 1 tarjeta que no está anulada ni cerrada. No se puede desactivar mientras la custodie.'
          : `Custodia ${tarjetasVigentes} tarjetas que no están anuladas ni cerradas. No se puede desactivar mientras las custodie.`,
      );
    }
  } else if (unidad.padreId) {
    const superior = await ctx.tx.unidadOrganizacional.findUnique({
      where: { id: unidad.padreId },
      select: { activa: true },
    });
    if (!superior?.activa) {
      throw new ErrorDeNegocio('La unidad superior está desactivada. Reactívela primero.');
    }
  }

  const { count } = await ctx.tx.unidadOrganizacional.updateMany({
    where: { id: unidad.id, version: entrada.version },
    data: { activa: entrada.activa, version: { increment: 1 } },
  });
  if (count === 0) throw new ErrorDeConflicto(`Unidad ${unidad.id}, versión ${entrada.version}`);

  ctx.anotarEvento({
    descripcion: `${entrada.activa ? 'Reactivó' : 'Desactivó'} la unidad «${unidad.nombre}» (${unidad.codigo})`,
    entidadTipo: 'UnidadOrganizacional',
    entidadId: unidad.id,
    entidadFolio: unidad.codigo,
    datosAntes: { activa: unidad.activa },
    datosDespues: { activa: entrada.activa },
  });
  return { id: unidad.id };
}

/**
 * Estructura base del árbol: la Dirección Nacional y una dirección regional por cada una de las 16
 * regiones. La usa la semilla. Lo que ya existe no se toca.
 */
export async function crearEstructuraBase(tx: Cliente): Promise<{ creadas: number }> {
  let creadas = 0;
  let nacional = await tx.unidadOrganizacional.findFirst({ where: { tipo: 'NACIONAL' } });
  if (!nacional) {
    nacional = await tx.unidadOrganizacional.create({
      data: { tipo: 'NACIONAL', codigo: 'NAC', nombre: 'Dirección Nacional', ruta: '/nac/' },
    });
    creadas += 1;
  }
  for (const regionCodigo of CODIGOS_DE_REGION) {
    const existe = await tx.unidadOrganizacional.findFirst({
      where: { tipo: 'DIRECCION_REGIONAL', regionCodigo },
      select: { id: true },
    });
    if (existe) continue;
    await insertarUnidad(
      tx,
      {
        tipo: 'DIRECCION_REGIONAL',
        codigo: `R${regionCodigo}`,
        nombre: nombreDeDireccionRegional(regionCodigo),
        regionCodigo,
      },
      nacional,
      null,
    );
    creadas += 1;
  }
  return { creadas };
}

import { Prisma, type CentroResponsabilidad } from '@/generated/prisma/client';
import type { CambioDeEstado, CentroNuevo, EdicionDeCentro } from '@/lib/unidades';
import type { ContextoDeServicio } from '@/server/acciones/cliente';
import {
  ErrorDeConflicto,
  ErrorDeNegocio,
  ErrorDeValidacion,
  ErrorNoEncontrado,
} from '@/server/errores';
import { exigirAlcance } from '@/server/permisos/verificar';

/**
 * Centros de responsabilidad (D.1): catálogo ligado a una unidad. Las asignaciones de tarjetas los
 * eligen de aquí (T3.2). No se borran: se desactivan. Exigen `admin.unidades` y que su unidad esté
 * dentro del alcance del usuario.
 */

const PERMISO = 'admin.unidades';

const CODIGO_REPETIDO = 'Ya existe un centro de responsabilidad con este código.';

function esCodigoRepetido(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    JSON.stringify(error.meta ?? {}).includes('codigo')
  );
}

async function centroEnAlcance(
  ctx: ContextoDeServicio,
  id: string,
): Promise<CentroResponsabilidad & { unidad: { ruta: string; activa: boolean; nombre: string } }> {
  const centro = await ctx.tx.centroResponsabilidad.findUnique({
    where: { id },
    include: { unidad: { select: { ruta: true, activa: true, nombre: true } } },
  });
  if (!centro) throw new ErrorNoEncontrado(`Centro ${id} inexistente`);
  exigirAlcance(ctx.usuario, PERMISO, centro.unidad.ruta);
  return centro;
}

export async function crearCentro(
  entrada: CentroNuevo,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  const unidad = await ctx.tx.unidadOrganizacional.findUnique({ where: { id: entrada.unidadId } });
  if (!unidad) throw new ErrorNoEncontrado(`Unidad ${entrada.unidadId} inexistente`);
  exigirAlcance(ctx.usuario, PERMISO, unidad.ruta);
  if (!unidad.activa) {
    throw new ErrorDeValidacion({
      unidadId: ['La unidad está desactivada. Elija una unidad activa.'],
    });
  }
  if (await ctx.tx.centroResponsabilidad.findUnique({ where: { codigo: entrada.codigo } })) {
    throw new ErrorDeValidacion({ codigo: [CODIGO_REPETIDO] });
  }

  let centro: CentroResponsabilidad;
  try {
    centro = await ctx.tx.centroResponsabilidad.create({
      data: {
        codigo: entrada.codigo,
        nombre: entrada.nombre,
        unidadId: unidad.id,
        creadoPorId: ctx.usuario.id,
      },
    });
  } catch (error) {
    if (esCodigoRepetido(error)) throw new ErrorDeValidacion({ codigo: [CODIGO_REPETIDO] });
    throw error;
  }

  ctx.anotarEvento({
    descripcion: `Creó el centro de responsabilidad «${centro.nombre}» (${centro.codigo})`,
    entidadTipo: 'CentroResponsabilidad',
    entidadId: centro.id,
    entidadFolio: centro.codigo,
    datosDespues: { codigo: centro.codigo, nombre: centro.nombre, unidad: unidad.codigo },
  });
  return { id: centro.id };
}

export async function editarCentro(
  entrada: EdicionDeCentro,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  const centro = await centroEnAlcance(ctx, entrada.id);
  const antes: Record<string, string> = {};
  const despues: Record<string, string> = {};
  if (entrada.codigo !== centro.codigo) {
    if (await ctx.tx.centroResponsabilidad.findUnique({ where: { codigo: entrada.codigo } })) {
      throw new ErrorDeValidacion({ codigo: [CODIGO_REPETIDO] });
    }
    antes.codigo = centro.codigo;
    despues.codigo = entrada.codigo;
  }
  if (entrada.nombre !== centro.nombre) {
    antes.nombre = centro.nombre;
    despues.nombre = entrada.nombre;
  }
  if (Object.keys(despues).length === 0) return { id: centro.id };

  const { count } = await ctx.tx.centroResponsabilidad.updateMany({
    where: { id: centro.id, version: entrada.version },
    data: { codigo: entrada.codigo, nombre: entrada.nombre, version: { increment: 1 } },
  });
  if (count === 0) throw new ErrorDeConflicto(`Centro ${centro.id}, versión ${entrada.version}`);

  ctx.anotarEvento({
    descripcion: `Editó el centro de responsabilidad «${entrada.nombre}» (${entrada.codigo})`,
    entidadTipo: 'CentroResponsabilidad',
    entidadId: centro.id,
    entidadFolio: entrada.codigo,
    datosAntes: antes,
    datosDespues: despues,
  });
  return { id: centro.id };
}

/** Desactiva o reactiva un centro. Para reactivarlo, su unidad debe estar activa. */
export async function cambiarEstadoDeCentro(
  entrada: CambioDeEstado,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  const centro = await centroEnAlcance(ctx, entrada.id);
  if (centro.activo === entrada.activa) return { id: centro.id };
  if (entrada.activa && !centro.unidad.activa) {
    throw new ErrorDeNegocio(
      `La unidad «${centro.unidad.nombre}» está desactivada. Reactívela primero.`,
    );
  }

  const { count } = await ctx.tx.centroResponsabilidad.updateMany({
    where: { id: centro.id, version: entrada.version },
    data: { activo: entrada.activa, version: { increment: 1 } },
  });
  if (count === 0) throw new ErrorDeConflicto(`Centro ${centro.id}, versión ${entrada.version}`);

  ctx.anotarEvento({
    descripcion: `${entrada.activa ? 'Reactivó' : 'Desactivó'} el centro de responsabilidad «${centro.nombre}» (${centro.codigo})`,
    entidadTipo: 'CentroResponsabilidad',
    entidadId: centro.id,
    entidadFolio: centro.codigo,
    datosAntes: { activo: centro.activo },
    datosDespues: { activo: entrada.activa },
  });
  return { id: centro.id };
}

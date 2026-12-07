import { Prisma } from '@/generated/prisma/client';
import type { EdicionDeValor, EstadoDeValor, ValorNuevo } from '@/lib/configuracion';
import type { ContextoDeServicio } from '@/server/acciones/cliente';
import {
  definicionDeCatalogo,
  type ClaveDeCatalogo,
  type DefinicionDeCatalogo,
} from '@/server/configuracion/catalogos';
import {
  ESTADOS_DE_TARJETA,
  etiquetaInicial,
  type EstadoDeTarjeta,
} from '@/server/configuracion/estados';
import {
  ErrorDeConflicto,
  ErrorDeNegocio,
  ErrorDeValidacion,
  ErrorNoEncontrado,
} from '@/server/errores';
import { exigirPermisoNacional } from '@/server/permisos/verificar';

/**
 * Valores de los catálogos (L.4, J.12; docs/04-modelo-de-datos.md, sección 10). Los catálogos los
 * define el código; el administrador agrega valores, los renombra, los ordena, los desactiva y los
 * reactiva. Valen para toda la institución: exigen `admin.catalogos` con alcance nacional
 * (docs/03-roles-y-permisos.md, «Reglas de alcance»). Un valor no se borra: desactivado, deja de
 * ofrecerse y se sigue viendo en los registros que lo usan.
 */

const PERMISO = 'admin.catalogos';

type Cliente = Prisma.TransactionClient;

const CODIGO_REPETIDO = 'Ya existe un valor con este código en el catálogo.';
const NOMBRE_REPETIDO = 'Ya existe un valor con este nombre en el catálogo.';

/** La base rechazó un código o un nombre repetido que otra persona guardó al mismo tiempo. */
function errorDeRepeticion(error: unknown): ErrorDeValidacion | null {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
    return null;
  }
  const detalle = JSON.stringify(error.meta ?? {});
  if (detalle.includes('codigo')) return new ErrorDeValidacion({ codigo: [CODIGO_REPETIDO] });
  if (detalle.includes('nombre')) return new ErrorDeValidacion({ nombre: [NOMBRE_REPETIDO] });
  return null;
}

/** El nombre no se repite en el catálogo aunque cambien las mayúsculas, ni con un valor desactivado. */
async function exigirNombreLibre(
  tx: Cliente,
  catalogoId: string,
  nombre: string,
  salvoId?: string,
): Promise<void> {
  const otro = await tx.itemCatalogo.findFirst({
    where: {
      catalogoId,
      nombre: { equals: nombre, mode: 'insensitive' },
      ...(salvoId ? { id: { not: salvoId } } : {}),
    },
    select: { activo: true },
  });
  if (!otro) return;
  throw new ErrorDeValidacion({
    nombre: [
      otro.activo
        ? NOMBRE_REPETIDO
        : 'Ya existe un valor desactivado con este nombre en el catálogo. Reactívelo en lugar de crear otro.',
    ],
  });
}

/** En los subestados, el estado de la tarjeta es obligatorio. En los demás catálogos no se usa. */
function estadoDelValor(
  definicion: DefinicionDeCatalogo | undefined,
  estado: string | undefined,
): EstadoDeTarjeta | null {
  if (!definicion?.porEstadoDeTarjeta) return null;
  if (!estado) throw new ErrorDeValidacion({ estado: ['Elija el estado de la tarjeta.'] });
  const conocido = ESTADOS_DE_TARJETA.find((codigo) => codigo === estado);
  if (!conocido) {
    throw new ErrorDeValidacion({ estado: ['Elija uno de los estados de la tarjeta.'] });
  }
  return conocido;
}

/** Referencia legible del valor en la bitácora: «FINALIDAD_ASIGNACION · CALZADO». */
function folio(clave: string, codigo: string): string {
  return `${clave} · ${codigo}`;
}

export async function crearValorDeCatalogo(
  entrada: ValorNuevo,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  const catalogo = await ctx.tx.catalogo.findUnique({
    where: { id: entrada.catalogoId },
    select: { id: true, clave: true, nombre: true },
  });
  if (!catalogo) throw new ErrorNoEncontrado(`Catálogo ${entrada.catalogoId} inexistente`);
  const estado = estadoDelValor(definicionDeCatalogo(catalogo.clave), entrada.estado);

  const repetido = await ctx.tx.itemCatalogo.findUnique({
    where: { catalogoId_codigo: { catalogoId: catalogo.id, codigo: entrada.codigo } },
    select: { id: true },
  });
  if (repetido) throw new ErrorDeValidacion({ codigo: [CODIGO_REPETIDO] });
  await exigirNombreLibre(ctx.tx, catalogo.id, entrada.nombre);

  let valor: { id: string };
  try {
    valor = await ctx.tx.itemCatalogo.create({
      data: {
        catalogoId: catalogo.id,
        codigo: entrada.codigo,
        nombre: entrada.nombre,
        orden: entrada.orden,
        ...(estado ? { datos: { estado } } : {}),
        creadoPorId: ctx.usuario.id,
      },
      select: { id: true },
    });
  } catch (error) {
    throw errorDeRepeticion(error) ?? error;
  }

  ctx.anotarEvento({
    descripcion: `Agregó el valor «${entrada.nombre}» al catálogo «${catalogo.nombre}»`,
    entidadTipo: 'ItemCatalogo',
    entidadId: valor.id,
    entidadFolio: folio(catalogo.clave, entrada.codigo),
    datosDespues: {
      catalogo: catalogo.nombre,
      codigo: entrada.codigo,
      nombre: entrada.nombre,
      orden: entrada.orden,
      ...(estado ? { estado: etiquetaInicial('TARJETA', estado) } : {}),
    },
  });
  return valor;
}

async function valorExistente(ctx: ContextoDeServicio, id: string) {
  const valor = await ctx.tx.itemCatalogo.findUnique({
    where: { id },
    include: { catalogo: { select: { clave: true, nombre: true } } },
  });
  if (!valor) throw new ErrorNoEncontrado(`Valor de catálogo ${id} inexistente`);
  return valor;
}

/** Cambia el nombre y el orden. El código y, en los subestados, el estado no cambian. */
export async function editarValorDeCatalogo(
  entrada: EdicionDeValor,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  const valor = await valorExistente(ctx, entrada.id);
  const antes: Record<string, string | number> = {};
  const despues: Record<string, string | number> = {};
  if (entrada.nombre !== valor.nombre) {
    await exigirNombreLibre(ctx.tx, valor.catalogoId, entrada.nombre, valor.id);
    antes.nombre = valor.nombre;
    despues.nombre = entrada.nombre;
  }
  if (entrada.orden !== valor.orden) {
    antes.orden = valor.orden;
    despues.orden = entrada.orden;
  }
  if (Object.keys(despues).length === 0) return { id: valor.id };

  let count: number;
  try {
    ({ count } = await ctx.tx.itemCatalogo.updateMany({
      where: { id: valor.id, version: entrada.version },
      data: { nombre: entrada.nombre, orden: entrada.orden, version: { increment: 1 } },
    }));
  } catch (error) {
    throw errorDeRepeticion(error) ?? error;
  }
  if (count === 0) throw new ErrorDeConflicto(`Valor ${valor.id}, versión ${entrada.version}`);

  ctx.anotarEvento({
    descripcion: `Editó el valor «${entrada.nombre}» del catálogo «${valor.catalogo.nombre}»`,
    entidadTipo: 'ItemCatalogo',
    entidadId: valor.id,
    entidadFolio: folio(valor.catalogo.clave, valor.codigo),
    datosAntes: antes,
    datosDespues: despues,
  });
  return { id: valor.id };
}

/**
 * Desactiva o reactiva un valor. No se desactiva un valor que usa la plataforma, ni el último valor
 * activo de un catálogo que sus registros exigen.
 */
export async function cambiarEstadoDeValor(
  entrada: EstadoDeValor,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  const valor = await valorExistente(ctx, entrada.id);
  if (valor.activo === entrada.activo) return { id: valor.id };
  if (!entrada.activo) {
    if (valor.esSistema) {
      throw new ErrorDeNegocio(
        'La plataforma usa este valor: se puede renombrar, pero no desactivar.',
      );
    }
    if (!definicionDeCatalogo(valor.catalogo.clave)?.opcional) {
      const otrosActivos = await ctx.tx.itemCatalogo.count({
        where: { catalogoId: valor.catalogoId, activo: true, id: { not: valor.id } },
      });
      if (otrosActivos === 0) {
        throw new ErrorDeNegocio(
          'Es el último valor activo del catálogo. Agregue o reactive otro antes de desactivarlo.',
        );
      }
    }
  }

  const { count } = await ctx.tx.itemCatalogo.updateMany({
    where: { id: valor.id, version: entrada.version },
    data: { activo: entrada.activo, version: { increment: 1 } },
  });
  if (count === 0) throw new ErrorDeConflicto(`Valor ${valor.id}, versión ${entrada.version}`);

  ctx.anotarEvento({
    descripcion: `${entrada.activo ? 'Reactivó' : 'Desactivó'} el valor «${valor.nombre}» del catálogo «${valor.catalogo.nombre}»`,
    entidadTipo: 'ItemCatalogo',
    entidadId: valor.id,
    entidadFolio: folio(valor.catalogo.clave, valor.codigo),
    datosAntes: { activo: valor.activo },
    datosDespues: { activo: entrada.activo },
  });
  return { id: valor.id };
}

/** Valor de catálogo elegido en un registro. */
export type ValorElegido = { id: string; codigo: string; nombre: string; datos: Prisma.JsonValue };

/**
 * Exige que el valor elegido en un registro sea de ese catálogo y esté activo (docs/04, sección 10):
 * uno desactivado deja de ofrecerse, y el servidor tampoco lo acepta. El valor que el registro ya
 * tenía (`conservar`) se acepta aunque esté desactivado. Si no cumple, el error va al campo
 * `campo` del formulario.
 */
export async function exigirValorDeCatalogo(
  tx: Cliente,
  {
    clave,
    id,
    campo,
    conservar,
  }: { clave: ClaveDeCatalogo; id: string; campo: string; conservar?: string | null },
): Promise<ValorElegido> {
  const valor = await tx.itemCatalogo.findFirst({
    where: { id, catalogo: { clave } },
    select: { id: true, codigo: true, nombre: true, activo: true, datos: true },
  });
  if (!valor) throw new ErrorDeValidacion({ [campo]: ['Elija un valor de la lista.'] });
  if (!valor.activo && valor.id !== conservar) {
    throw new ErrorDeValidacion({ [campo]: [`«${valor.nombre}» está desactivado. Elija otro.`] });
  }
  return { id: valor.id, codigo: valor.codigo, nombre: valor.nombre, datos: valor.datos };
}

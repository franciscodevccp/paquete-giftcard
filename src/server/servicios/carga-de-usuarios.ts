import { Prisma } from '@/generated/prisma/client';
import { normalizarTexto } from '@/lib/regiones';
import { cargoDeUsuario, correoDeUsuario, nombreDeUsuario } from '@/lib/usuarios';
import type { ContextoDeServicio } from '@/server/acciones/cliente';
import { ErrorDeNegocio } from '@/server/errores';
import type { LectorDeParametros } from '@/server/parametros';
import { estaEnAlcance, tieneAlcanceNacional } from '@/server/permisos/verificar';

import { leerFilasDelArchivo, type ArchivoDeCarga, type FormatoDeCarga } from './archivos-de-carga';

/**
 * Carga masiva de usuarios desde Excel o CSV (J.9, L.5), con vista previa: primero se revisa el
 * archivo y se muestra el resultado de cada fila; la carga se confirma solo si no hay errores, y
 * entonces se guardan todos los usuarios o ninguno.
 *
 * Columnas: nombre, correo, cargo, código de unidad y rol. El cargo y el rol son opcionales; el rol
 * se asigna con alcance en la unidad del usuario. Los usuarios quedan activos y sin contraseña:
 * cada uno define la suya con el enlace de recuperación de acceso (docs/03-roles-y-permisos.md,
 * «Ciclo de vida del usuario»).
 */

const PERMISO = 'admin.usuarios';

type Columna = 'nombre' | 'correo' | 'cargo' | 'codigo_unidad' | 'rol';

const FORMATO: FormatoDeCarga<Columna> = {
  encabezados: {
    nombre: 'nombre',
    'nombre completo': 'nombre',
    correo: 'correo',
    'correo electronico': 'correo',
    email: 'correo',
    cargo: 'cargo',
    'codigo de unidad': 'codigo_unidad',
    'codigo unidad': 'codigo_unidad',
    codigo_unidad: 'codigo_unidad',
    'codigo de la unidad': 'codigo_unidad',
    unidad: 'codigo_unidad',
    rol: 'rol',
  },
  obligatorias: ['nombre', 'correo', 'codigo_unidad'],
  nombres: {
    nombre: 'nombre',
    correo: 'correo',
    cargo: 'cargo',
    codigo_unidad: 'código de unidad',
    rol: 'rol',
  },
};

/** Unidad inexistente o fuera del alcance: el mismo mensaje, para no revelar qué existe. */
export const UNIDAD_NO_DISPONIBLE =
  'Código de unidad: no hay una unidad con ese código a su alcance.';

export const ROL_DE_ADMINISTRACION =
  'Rol: da permisos de administración, y esos roles los asigna solo quien administra los roles de toda la institución.';

/** Fila del archivo, con su número tal como se ve en la planilla. */
export type FilaDeCargaDeUsuarios = {
  fila: number;
  nombre: string;
  correo: string;
  cargo: string;
  codigoUnidad: string;
  rol: string;
};

export type FilaDeUsuarioRevisada = FilaDeCargaDeUsuarios & {
  /** Nombre de la unidad, si se encontró a su alcance. */
  unidad: string | null;
  errores: string[];
};

export type RevisionDeCargaDeUsuarios = {
  filas: FilaDeUsuarioRevisada[];
  validas: number;
  conErrores: number;
};

/** Fila lista para cargar, con la unidad y el rol ya resueltos. */
type FilaResuelta = {
  fila: FilaDeUsuarioRevisada;
  unidad: { id: string; codigo: string; nombre: string } | null;
  rol: { id: string; nombre: string } | null;
};

/** Lee el archivo y devuelve sus filas. Un archivo que no se puede usar es un error del campo. */
export async function leerArchivoDeUsuarios(
  archivo: ArchivoDeCarga,
  cliente: LectorDeParametros,
): Promise<FilaDeCargaDeUsuarios[]> {
  const filas = await leerFilasDelArchivo(archivo, FORMATO, cliente);
  return filas.map(({ fila, valores }) => ({
    fila,
    nombre: valores.nombre,
    correo: valores.correo,
    cargo: valores.cargo,
    codigoUnidad: valores.codigo_unidad.toUpperCase(),
    rol: valores.rol,
  }));
}

/** Primer mensaje de un esquema que rechaza el valor, o null si lo acepta. */
function problemaDe<T>(
  resultado:
    { success: true; data: T } | { success: false; error: { issues: { message: string }[] } },
): string | null {
  return resultado.success ? null : (resultado.error.issues[0]?.message ?? 'Valor inválido.');
}

async function resolver(
  filas: FilaDeCargaDeUsuarios[],
  ctx: ContextoDeServicio,
): Promise<FilaResuelta[]> {
  const unidades = new Map(
    (
      await ctx.tx.unidadOrganizacional.findMany({
        where: { codigo: { in: [...new Set(filas.map((fila) => fila.codigoUnidad))] } },
        select: { id: true, codigo: true, nombre: true, ruta: true, activa: true },
      })
    ).map((unidad) => [unidad.codigo, unidad]),
  );
  const roles = new Map(
    (
      await ctx.tx.rol.findMany({
        select: {
          id: true,
          nombre: true,
          activo: true,
          _count: {
            select: { permisos: { where: { permiso: { clave: { startsWith: 'admin.' } } } } },
          },
        },
      })
    ).map((rol) => [normalizarTexto(rol.nombre), rol]),
  );
  const administraRoles = tieneAlcanceNacional(ctx.usuario, 'admin.roles');

  const resueltas = filas.map((original): FilaResuelta => {
    const errores: string[] = [];
    const nombre = nombreDeUsuario.safeParse(original.nombre);
    const correo = correoDeUsuario.safeParse(original.correo);
    const cargo = cargoDeUsuario.safeParse(original.cargo);
    for (const [campo, problema] of [
      ['Nombre', problemaDe(nombre)],
      ['Correo', problemaDe(correo)],
      ['Cargo', problemaDe(cargo)],
    ] as const) {
      if (problema) errores.push(`${campo}: ${problema}`);
    }

    let unidad: FilaResuelta['unidad'] = null;
    const encontrada = unidades.get(original.codigoUnidad);
    if (!original.codigoUnidad) {
      errores.push('Código de unidad: indique la unidad principal del usuario.');
    } else if (!encontrada || !estaEnAlcance(ctx.usuario, PERMISO, encontrada.ruta)) {
      errores.push(UNIDAD_NO_DISPONIBLE);
    } else if (!encontrada.activa) {
      errores.push('Código de unidad: la unidad está desactivada.');
    } else {
      unidad = { id: encontrada.id, codigo: encontrada.codigo, nombre: encontrada.nombre };
    }

    let rol: FilaResuelta['rol'] = null;
    if (original.rol) {
      const encontrado = roles.get(normalizarTexto(original.rol));
      if (!encontrado || !encontrado.activo) {
        errores.push('Rol: no hay un rol activo con ese nombre.');
      } else if (encontrado._count.permisos > 0 && !administraRoles) {
        errores.push(ROL_DE_ADMINISTRACION);
      } else {
        rol = { id: encontrado.id, nombre: encontrado.nombre };
      }
    }

    return {
      fila: {
        ...original,
        nombre: nombre.success ? nombre.data : original.nombre,
        correo: correo.success ? correo.data : original.correo,
        cargo: cargo.success ? cargo.data : original.cargo,
        rol: rol?.nombre ?? original.rol,
        unidad: unidad?.nombre ?? null,
        errores,
      },
      unidad,
      rol,
    };
  });

  // Correos repetidos dentro del archivo y ya registrados en la plataforma
  const porCorreo = new Map<string, FilaDeUsuarioRevisada[]>();
  for (const { fila } of resueltas) {
    if (!fila.correo) continue;
    porCorreo.set(fila.correo, [...(porCorreo.get(fila.correo) ?? []), fila]);
  }
  for (const repetidas of porCorreo.values()) {
    if (repetidas.length < 2) continue;
    const lista = repetidas.map((fila) => fila.fila).join(', ');
    for (const fila of repetidas) fila.errores.push(`Correo: se repite en las filas ${lista}.`);
  }
  const registrados = new Set(
    (
      await ctx.tx.user.findMany({
        where: { email: { in: [...porCorreo.keys()] } },
        select: { email: true },
      })
    ).map((usuario) => usuario.email),
  );
  for (const { fila } of resueltas) {
    if (registrados.has(fila.correo)) {
      fila.errores.push('Correo: ya existe un usuario con este correo.');
    }
  }
  return resueltas;
}

/**
 * Revisa cada fila: nombre, correo válido, nuevo y sin repetir, cargo, unidad principal (existente,
 * activa y dentro del alcance) y rol (activo y que quien carga pueda asignar).
 */
export async function revisarCargaDeUsuarios(
  filas: FilaDeCargaDeUsuarios[],
  ctx: ContextoDeServicio,
): Promise<RevisionDeCargaDeUsuarios> {
  const revisadas = (await resolver(filas, ctx)).map(({ fila }) => fila);
  const conErrores = revisadas.filter((fila) => fila.errores.length > 0).length;
  return { filas: revisadas, validas: revisadas.length - conErrores, conErrores };
}

/**
 * Carga los usuarios del archivo, todos o ninguno, con su rol si lo trae. Se insertan de una vez:
 * un archivo grande no alarga la transacción.
 */
export async function cargarUsuarios(
  filas: FilaDeCargaDeUsuarios[],
  ctx: ContextoDeServicio,
): Promise<{ creados: number }> {
  const resueltas = await resolver(filas, ctx);
  const listas = resueltas.flatMap(({ fila, unidad, rol }) =>
    fila.errores.length === 0 && unidad ? [{ fila, unidad, rol }] : [],
  );
  if (listas.length < resueltas.length) {
    throw new ErrorDeNegocio(
      'El archivo tiene filas con errores. Corríjalas, revise el archivo de nuevo y vuelva a cargarlo.',
    );
  }

  let creados: { id: string; email: string }[];
  try {
    creados = await ctx.tx.user.createManyAndReturn({
      data: listas.map(({ fila, unidad }) => ({
        name: fila.nombre,
        email: fila.correo,
        cargo: fila.cargo === '' ? null : fila.cargo,
        unidadPrincipalId: unidad.id,
      })),
      select: { id: true, email: true },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ErrorDeNegocio(
        'Mientras tanto se registró otro usuario con uno de estos correos. Revise el archivo de nuevo.',
      );
    }
    throw error;
  }
  const idPorCorreo = new Map(creados.map((usuario) => [usuario.email, usuario.id]));

  const ahora = new Date();
  const asignaciones = listas.flatMap(({ fila, unidad, rol }) => {
    const usuarioId = idPorCorreo.get(fila.correo);
    if (!rol || !usuarioId) return [];
    const creadoPorId = ctx.usuario.id;
    return [{ usuarioId, rolId: rol.id, unidadId: unidad.id, vigenteDesde: ahora, creadoPorId }];
  });
  if (asignaciones.length > 0) await ctx.tx.usuarioRol.createMany({ data: asignaciones });

  for (const { fila, unidad, rol } of listas) {
    ctx.anotarEvento({
      descripcion: `Creó el usuario ${fila.nombre} (${fila.correo}) en ${unidad.nombre} por carga masiva`,
      entidadTipo: 'Usuario',
      entidadId: idPorCorreo.get(fila.correo),
      entidadFolio: fila.correo,
      datosDespues: {
        nombre: fila.nombre,
        correo: fila.correo,
        cargo: fila.cargo === '' ? null : fila.cargo,
        unidad: unidad.codigo,
        estado: 'ACTIVO',
        ...(rol ? { rol: rol.nombre, alcance: unidad.codigo } : {}),
      },
    });
  }
  return { creados: creados.length };
}

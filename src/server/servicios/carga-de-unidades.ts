import Papa from 'papaparse';
import { readSheet } from 'read-excel-file/node';

import type { UnidadOrganizacional } from '@/generated/prisma/client';
import { normalizarTexto, regionDesdeTexto, type CodigoDeRegion } from '@/lib/regiones';
import { codigo as esquemaDeCodigo, type TipoDeUnidad } from '@/lib/unidades';
import type { ContextoDeServicio } from '@/server/acciones/cliente';
import { ErrorDeNegocio, ErrorDeValidacion } from '@/server/errores';
import { leerParametrosDeCarga } from '@/server/parametros';
import { estaEnAlcance } from '@/server/permisos/verificar';

import { insertarUnidad, problemaDeLugar } from './unidades';

/**
 * Carga masiva de unidades desde Excel o CSV (J.9, L.5), con vista previa: primero se revisa el
 * archivo y se muestra el resultado de cada fila; la carga se confirma solo si no hay errores, y
 * entonces se guardan todas las unidades o ninguna.
 *
 * Columnas: código, nombre, tipo, código superior y región (esta, solo para las direcciones
 * regionales: las demás unidades toman la de su unidad superior). La unidad superior puede existir
 * en la plataforma o venir en el mismo archivo.
 */

const PERMISO = 'admin.unidades';

/** Tamaño máximo del archivo. Next.js acepta hasta 1 MB por acción de servidor. */
export const TAMANO_MAXIMO_DE_CARGA = 1024 * 1024;

type Columna = 'codigo' | 'nombre' | 'tipo' | 'codigo_superior' | 'region';

/** Encabezados aceptados, ya normalizados (sin tildes, en minúsculas). */
const ENCABEZADOS: Record<string, Columna> = {
  codigo: 'codigo',
  nombre: 'nombre',
  tipo: 'tipo',
  'codigo superior': 'codigo_superior',
  codigo_superior: 'codigo_superior',
  'unidad superior': 'codigo_superior',
  region: 'region',
};

const COLUMNAS_OBLIGATORIAS: readonly Columna[] = ['codigo', 'nombre', 'tipo', 'codigo_superior'];

/** Nombre de cada columna en los mensajes. */
const NOMBRES_DE_COLUMNA: Record<Columna, string> = {
  codigo: 'código',
  nombre: 'nombre',
  tipo: 'tipo',
  codigo_superior: 'código superior',
  region: 'región',
};

/** Superior inexistente o fuera del alcance: el mismo mensaje, para no revelar qué existe. */
const SUPERIOR_NO_DISPONIBLE =
  'Código superior: no hay una unidad con ese código a su alcance ni en el archivo.';

/** Tipos que se aceptan en el archivo, normalizados. La Dirección Nacional no se carga. */
const TIPOS: Record<string, TipoDeUnidad> = {
  'direccion regional': 'DIRECCION_REGIONAL',
  direccion_regional: 'DIRECCION_REGIONAL',
  'residencia familiar': 'RESIDENCIA_FAMILIAR',
  residencia_familiar: 'RESIDENCIA_FAMILIAR',
  residencia: 'RESIDENCIA_FAMILIAR',
  'programa de familias de acogida': 'PROGRAMA_FAE',
  'programa fae': 'PROGRAMA_FAE',
  programa_fae: 'PROGRAMA_FAE',
  fae: 'PROGRAMA_FAE',
  otra: 'OTRA',
  'otra unidad': 'OTRA',
};

export type ArchivoDeCarga = { nombre: string; contenido: Uint8Array };

/** Fila del archivo, con su número tal como se ve en la planilla. */
export type FilaDeCarga = {
  fila: number;
  codigo: string;
  nombre: string;
  tipo: string;
  codigoSuperior: string;
  region: string;
};

export type FilaRevisada = FilaDeCarga & {
  tipoDeUnidad: TipoDeUnidad | null;
  regionCodigo: CodigoDeRegion | null;
  errores: string[];
};

export type RevisionDeCarga = {
  filas: FilaRevisada[];
  validas: number;
  conErrores: number;
};

function errorDeArchivo(mensaje: string): ErrorDeValidacion {
  return new ErrorDeValidacion({ archivo: [mensaje] });
}

function texto(valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  if (valor instanceof Date) return valor.toISOString();
  return String(valor).trim();
}

async function leerCeldas(archivo: ArchivoDeCarga): Promise<unknown[][]> {
  const extension = archivo.nombre.toLowerCase().split('.').at(-1);
  if (archivo.contenido.byteLength > TAMANO_MAXIMO_DE_CARGA) {
    throw errorDeArchivo('El archivo puede pesar hasta 1 MB.');
  }

  if (extension === 'xlsx') {
    // Un .xlsx es un archivo ZIP: empieza con «PK».
    const [p, k] = archivo.contenido;
    if (p !== 0x50 || k !== 0x4b) throw errorDeArchivo('El archivo no es un Excel válido (.xlsx).');
    try {
      return await readSheet(Buffer.from(archivo.contenido));
    } catch {
      throw errorDeArchivo('No se pudo leer el archivo Excel. Revise que no esté dañado.');
    }
  }

  if (extension === 'csv') {
    let contenido: string;
    try {
      contenido = new TextDecoder('utf-8', { fatal: true }).decode(archivo.contenido);
    } catch {
      throw errorDeArchivo('El archivo CSV debe estar guardado en UTF-8.');
    }
    const resultado = Papa.parse<string[]>(contenido.replace(/^﻿/, ''), {
      skipEmptyLines: 'greedy',
    });
    return resultado.data;
  }

  throw errorDeArchivo('Suba un archivo Excel (.xlsx) o CSV (.csv).');
}

/** Lee el archivo y devuelve sus filas. Un archivo que no se puede usar es un error del campo. */
export async function leerArchivoDeUnidades(archivo: ArchivoDeCarga): Promise<FilaDeCarga[]> {
  const [encabezado = [], ...datos] = await leerCeldas(archivo);

  const posiciones = new Map<Columna, number>();
  encabezado.forEach((celda, posicion) => {
    const columna = ENCABEZADOS[normalizarTexto(texto(celda))];
    if (columna && !posiciones.has(columna)) posiciones.set(columna, posicion);
  });
  const faltantes = COLUMNAS_OBLIGATORIAS.filter((columna) => !posiciones.has(columna));
  if (faltantes.length > 0) {
    throw errorDeArchivo(
      `Faltan columnas en la primera fila: ${faltantes.map((columna) => NOMBRES_DE_COLUMNA[columna]).join(', ')}.`,
    );
  }

  const filas = datos
    .map((celdas, indice) => {
      const valor = (columna: Columna) => {
        const posicion = posiciones.get(columna);
        return posicion === undefined ? '' : texto(celdas[posicion]);
      };
      return {
        fila: indice + 2,
        codigo: valor('codigo'),
        nombre: valor('nombre'),
        tipo: valor('tipo'),
        codigoSuperior: valor('codigo_superior'),
        region: valor('region'),
      };
    })
    .filter((fila) => fila.codigo || fila.nombre || fila.tipo || fila.codigoSuperior);

  if (filas.length === 0) throw errorDeArchivo('El archivo no tiene filas para cargar.');
  const { maxFilas } = await leerParametrosDeCarga();
  if (filas.length > maxFilas) {
    throw errorDeArchivo(`El archivo tiene ${filas.length} filas: el máximo es ${maxFilas}.`);
  }
  return filas;
}

/**
 * Revisa cada fila: datos obligatorios, código nuevo y sin repetir, tipo, región de las direcciones
 * regionales y unidad superior (existente, activa, dentro del alcance y del tipo que corresponde, o
 * definida en el mismo archivo).
 */
export async function revisarCarga(
  filas: FilaDeCarga[],
  ctx: ContextoDeServicio,
): Promise<RevisionDeCarga> {
  const revisadas: FilaRevisada[] = filas.map((fila) => {
    const errores: string[] = [];
    const codigo = esquemaDeCodigo.safeParse(fila.codigo);
    if (!codigo.success) errores.push(`Código: ${codigo.error.issues[0]?.message ?? 'inválido'}`);
    if (fila.nombre.length < 3 || fila.nombre.length > 150) {
      errores.push('Nombre: debe tener entre 3 y 150 caracteres.');
    }
    const tipoDeUnidad = TIPOS[normalizarTexto(fila.tipo)] ?? null;
    if (!tipoDeUnidad) {
      errores.push(
        'Tipo: use Dirección Regional, Residencia Familiar, Programa de Familias de Acogida u Otra.',
      );
    }
    const regionCodigo =
      tipoDeUnidad === 'DIRECCION_REGIONAL' ? regionDesdeTexto(fila.region) : null;
    if (tipoDeUnidad === 'DIRECCION_REGIONAL' && !regionCodigo) {
      errores.push('Región: indique una de las 16 regiones, por su código o su nombre.');
    }
    if (!fila.codigoSuperior) errores.push('Código superior: indique la unidad de la que depende.');
    return {
      ...fila,
      codigo: codigo.success ? codigo.data : fila.codigo,
      codigoSuperior: fila.codigoSuperior.toUpperCase(),
      tipoDeUnidad,
      regionCodigo,
      errores,
    };
  });

  // Códigos y regiones repetidos dentro del archivo
  const porCodigo = new Map<string, FilaRevisada[]>();
  const porRegion = new Map<string, FilaRevisada[]>();
  for (const fila of revisadas) {
    porCodigo.set(fila.codigo, [...(porCodigo.get(fila.codigo) ?? []), fila]);
    if (fila.regionCodigo) {
      porRegion.set(fila.regionCodigo, [...(porRegion.get(fila.regionCodigo) ?? []), fila]);
    }
  }
  for (const repetidas of porCodigo.values()) {
    if (repetidas.length < 2) continue;
    const lista = repetidas.map((fila) => fila.fila).join(', ');
    for (const fila of repetidas) fila.errores.push(`Código: se repite en las filas ${lista}.`);
  }
  for (const repetidas of porRegion.values()) {
    if (repetidas.length < 2) continue;
    const lista = repetidas.map((fila) => fila.fila).join(', ');
    for (const fila of repetidas) {
      fila.errores.push(
        `Región: hay más de una dirección regional para la región (filas ${lista}).`,
      );
    }
  }

  // Lo que ya existe en la plataforma
  const codigos = [...new Set(revisadas.flatMap((fila) => [fila.codigo, fila.codigoSuperior]))];
  const existentes = new Map(
    (await ctx.tx.unidadOrganizacional.findMany({ where: { codigo: { in: codigos } } })).map(
      (unidad) => [unidad.codigo, unidad],
    ),
  );
  const regiones = [...porRegion.keys()];
  const regionesOcupadas = new Map(
    (
      await ctx.tx.unidadOrganizacional.findMany({
        where: { tipo: 'DIRECCION_REGIONAL', regionCodigo: { in: regiones } },
        select: { regionCodigo: true, nombre: true },
      })
    ).map((unidad) => [unidad.regionCodigo, unidad.nombre]),
  );

  for (const fila of revisadas) {
    if (existentes.has(fila.codigo))
      fila.errores.push('Código: ya existe una unidad con este código.');
    const ocupada = fila.regionCodigo && regionesOcupadas.get(fila.regionCodigo);
    if (ocupada) fila.errores.push(`Región: ya tiene su dirección regional (${ocupada}).`);
  }

  // Unidad superior: en la plataforma o en el mismo archivo
  const enElArchivo = new Map(revisadas.map((fila) => [fila.codigo, fila]));
  // Si el tipo de la fila no se reconoce, igual se informa un superior que no existe.
  for (const fila of revisadas) {
    if (!fila.codigoSuperior) continue;
    if (fila.codigoSuperior === fila.codigo) {
      fila.errores.push('Código superior: una unidad no puede depender de sí misma.');
      continue;
    }
    const existente = existentes.get(fila.codigoSuperior);
    if (existente) {
      if (!estaEnAlcance(ctx.usuario, PERMISO, existente.ruta)) {
        fila.errores.push(SUPERIOR_NO_DISPONIBLE);
        continue;
      }
      const problema = fila.tipoDeUnidad && problemaDeLugar(fila.tipoDeUnidad, existente);
      if (problema) fila.errores.push(`Código superior: ${problema}`);
      continue;
    }
    const superior = enElArchivo.get(fila.codigoSuperior);
    if (!superior) {
      fila.errores.push(SUPERIOR_NO_DISPONIBLE);
      continue;
    }
    if (fila.tipoDeUnidad && superior.tipoDeUnidad) {
      const problema = problemaDeLugar(fila.tipoDeUnidad, {
        tipo: superior.tipoDeUnidad,
        activa: true,
      });
      if (problema) fila.errores.push(`Código superior: ${problema}`);
    }
  }
  // Una fila que depende de otra del archivo con errores tampoco se puede cargar. Si el superior ya
  // existe en la plataforma, vale ese, aunque una fila del archivo repita su código.
  let cambio = true;
  while (cambio) {
    cambio = false;
    for (const fila of revisadas) {
      if (existentes.has(fila.codigoSuperior)) continue;
      const superior = enElArchivo.get(fila.codigoSuperior);
      if (fila.errores.length === 0 && superior && superior.errores.length > 0) {
        fila.errores.push(`Código superior: la fila ${superior.fila} tiene errores.`);
        cambio = true;
      }
    }
  }

  const conErrores = revisadas.filter((fila) => fila.errores.length > 0).length;
  return { filas: revisadas, validas: revisadas.length - conErrores, conErrores };
}

/** Carga las unidades del archivo, todas o ninguna, en orden: cada una después de su superior. */
export async function cargarUnidades(
  filas: FilaDeCarga[],
  ctx: ContextoDeServicio,
): Promise<{ creadas: number }> {
  const revision = await revisarCarga(filas, ctx);
  if (revision.conErrores > 0) {
    throw new ErrorDeNegocio(
      'El archivo tiene filas con errores. Corríjalas, revise el archivo de nuevo y vuelva a cargarlo.',
    );
  }

  const creadas = new Map<string, UnidadOrganizacional>();
  const superiores = new Map(
    (
      await ctx.tx.unidadOrganizacional.findMany({
        where: { codigo: { in: revision.filas.map((fila) => fila.codigoSuperior) } },
      })
    ).map((unidad) => [unidad.codigo, unidad]),
  );
  let pendientes = revision.filas;
  while (pendientes.length > 0) {
    const listas = pendientes.filter(
      (fila) => superiores.has(fila.codigoSuperior) || creadas.has(fila.codigoSuperior),
    );
    // La revisión descarta los ciclos; esto solo evita un bucle sin fin.
    if (listas.length === 0) throw new ErrorDeNegocio('Las unidades del archivo forman un ciclo.');
    for (const fila of listas) {
      const superior = superiores.get(fila.codigoSuperior) ?? creadas.get(fila.codigoSuperior);
      if (!superior || !fila.tipoDeUnidad) continue;
      const unidad = await insertarUnidad(
        ctx.tx,
        {
          tipo: fila.tipoDeUnidad,
          codigo: fila.codigo,
          nombre: fila.nombre,
          regionCodigo: fila.regionCodigo,
        },
        superior,
        ctx.usuario.id,
      );
      creadas.set(unidad.codigo, unidad);
      ctx.anotarEvento({
        descripcion: `Creó la unidad «${unidad.nombre}» (${unidad.codigo}) por carga masiva`,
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
    }
    pendientes = pendientes.filter((fila) => !creadas.has(fila.codigo));
  }
  return { creadas: creadas.size };
}

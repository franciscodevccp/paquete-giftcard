import { z } from 'zod';

import {
  definicionDeParametro,
  MODULOS_DE_PARAMETROS,
  PARAMETROS,
  textoDelRango,
  textoDelValor,
  valorEnElFormulario,
  type DefinicionDeParametro,
  type ModuloDeParametro,
} from '@/server/configuracion/parametros';
import { db } from '@/server/db';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { tieneAlcanceNacional } from '@/server/permisos/verificar';

/**
 * Lecturas de los parámetros para su pantalla (L.1, L.4, J.12; docs/05-reglas-de-negocio.md,
 * sección 11). Exigen `admin.parametros` con alcance nacional. Quien usa un parámetro no pasa por
 * aquí: lo lee con src/server/parametros.ts.
 */

const PERMISO = 'admin.parametros';

function esIdentificador(id: string): boolean {
  return z.uuid().safeParse(id).success;
}

function puedeAdministrar(usuario: ContextoDeUsuario): boolean {
  return tieneAlcanceNacional(usuario, PERMISO);
}

const CLAVES = Object.keys(PARAMETROS);

export type FilaDeParametro = {
  id: string;
  clave: string;
  nombre: string;
  descripcion: string;
  /** Valor vigente, como se muestra: «30 días». */
  valor: string;
  /** Rige el valor inicial: nadie lo ha cambiado. */
  esInicial: boolean;
  editable: boolean;
  actualizadoEn: Date | null;
  actualizadoPor: string | null;
};

export type ParametrosDeModulo = {
  modulo: ModuloDeParametro;
  nombre: string;
  parametros: FilaDeParametro[];
};

const COLUMNAS = {
  id: true,
  clave: true,
  valor: true,
  version: true,
  actualizadoEn: true,
  actualizadoPor: { select: { name: true } },
} as const;

type ParametroGuardado = {
  id: string;
  clave: string;
  valor: unknown;
  actualizadoEn: Date | null;
  actualizadoPor: { name: string } | null;
};

function aFila(parametro: ParametroGuardado, definicion: DefinicionDeParametro): FilaDeParametro {
  return {
    id: parametro.id,
    clave: parametro.clave,
    nombre: definicion.nombre,
    descripcion: definicion.descripcion,
    valor: textoDelValor(definicion, parametro.valor),
    esInicial: parametro.actualizadoEn === null,
    editable: definicion.editable !== false,
    actualizadoEn: parametro.actualizadoEn,
    actualizadoPor: parametro.actualizadoPor?.name ?? null,
  };
}

/**
 * Los parámetros que define el código, agrupados por módulo y en su orden, con el valor vigente y
 * quién lo cambió. Es una lista cerrada: se muestra completa.
 */
export async function listarParametros(usuario: ContextoDeUsuario): Promise<ParametrosDeModulo[]> {
  if (!puedeAdministrar(usuario)) return [];
  const guardados = new Map(
    (await db.parametro.findMany({ where: { clave: { in: CLAVES } }, select: COLUMNAS })).map(
      (parametro) => [parametro.clave, parametro],
    ),
  );
  const grupos = new Map<ModuloDeParametro, FilaDeParametro[]>();
  for (const [clave, definicion] of Object.entries(PARAMETROS)) {
    const guardado = guardados.get(clave);
    if (!guardado) continue;
    grupos.set(definicion.modulo, [
      ...(grupos.get(definicion.modulo) ?? []),
      aFila(guardado, definicion),
    ]);
  }
  return (Object.keys(MODULOS_DE_PARAMETROS) as ModuloDeParametro[])
    .filter((modulo) => grupos.has(modulo))
    .map((modulo) => ({
      modulo,
      nombre: MODULOS_DE_PARAMETROS[modulo],
      parametros: grupos.get(modulo) ?? [],
    }));
}

export type DetalleDeParametro = FilaDeParametro & {
  modulo: string;
  tipo: DefinicionDeParametro['tipo'];
  version: number;
  /** Valor inicial, como se muestra. */
  inicial: string;
  /** Rango permitido, en palabras. */
  rango: string;
  /** Valor vigente como lo escribe el formulario. */
  valorEnElFormulario: string;
  /** Opciones del campo, en un sí o no o una lista de opciones. */
  opciones: { valor: string; etiqueta: string }[];
};

/** Un parámetro, o null si no existe, el código ya no lo define o el usuario no lo administra. */
export async function obtenerParametro(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<DetalleDeParametro | null> {
  if (!puedeAdministrar(usuario) || !esIdentificador(id)) return null;
  const parametro = await db.parametro.findUnique({ where: { id }, select: COLUMNAS });
  const definicion = parametro ? definicionDeParametro(parametro.clave) : undefined;
  if (!parametro || !definicion) return null;
  const opciones =
    definicion.tipo === 'BOOLEANO'
      ? [
          { valor: 'si', etiqueta: 'Sí' },
          { valor: 'no', etiqueta: 'No' },
        ]
      : definicion.tipo === 'OPCION'
        ? Object.entries(definicion.opciones).map(([valor, etiqueta]) => ({ valor, etiqueta }))
        : [];
  return {
    ...aFila(parametro, definicion),
    modulo: MODULOS_DE_PARAMETROS[definicion.modulo],
    tipo: definicion.tipo,
    version: parametro.version,
    inicial: textoDelValor(definicion, definicion.inicial),
    rango: textoDelRango(definicion),
    valorEnElFormulario: valorEnElFormulario(definicion, parametro.valor),
    opciones,
  };
}

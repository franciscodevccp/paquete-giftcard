import type { Prisma } from '@/generated/prisma/client';
import { REGIONES } from '@/lib/regiones';
import { db } from '@/server/db';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { exigirPermiso, unidadesEnAlcance } from '@/server/permisos/verificar';
import {
  columnasTotalizadas,
  sumarColumnas,
  type EntradaDeReporte,
  type Opcion,
  type Reporte,
  type ResultadoDeReporte,
} from '@/server/reportes/definicion';
import {
  diasDelPeriodo,
  filtroDelPeriodo,
  periodoInvertido,
  type ParametrosDeReporte,
} from '@/server/reportes/parametros';

/**
 * Consulta de los reportes (T9.1; RN-125): lo común a todos, alrededor de la consulta de cada
 * definición. El alcance de `reportes.ver`, la región y la unidad elegidas (con las que dependen de
 * ella) y el período van dentro de la consulta, nunca después en memoria.
 */

export const PERMISO_DE_REPORTES: ClaveDePermiso = 'reportes.ver';

/**
 * Las unidades que entran al reporte: las del alcance, de la región elegida, y la unidad elegida con
 * las que dependen de ella. Una unidad fuera del alcance no devuelve nada, como en los listados.
 */
async function unidadesDelReporte(
  usuario: ContextoDeUsuario,
  filtros: ParametrosDeReporte['filtros'],
): Promise<Prisma.UnidadOrganizacionalWhereInput> {
  const alcance = unidadesEnAlcance(usuario, PERMISO_DE_REPORTES);
  const condiciones: Prisma.UnidadOrganizacionalWhereInput[] = [alcance];
  if (filtros.region) condiciones.push({ regionCodigo: filtros.region });
  if (filtros.unidad) {
    const elegida = await db.unidadOrganizacional.findFirst({
      where: { AND: [{ id: filtros.unidad }, alcance] },
      select: { ruta: true },
    });
    condiciones.push(elegida ? { ruta: { startsWith: elegida.ruta } } : { id: { in: [] } });
  }
  return { AND: condiciones };
}

/** Lo que recibe la consulta de la definición: el alcance y los parámetros ya validados. */
export async function entradaDelReporte(
  usuario: ContextoDeUsuario,
  reporte: Reporte,
  parametros: Pick<ParametrosDeReporte, 'filtros'>,
): Promise<EntradaDeReporte> {
  const { filtros } = parametros;
  const propios: Record<string, string> = {};
  for (const filtro of reporte.filtros) {
    const valor = filtros[filtro.clave];
    if (valor !== undefined) propios[filtro.clave] = valor;
  }
  return {
    usuario,
    unidades: await unidadesDelReporte(usuario, filtros),
    periodo: filtroDelPeriodo(reporte.periodo.tipo, filtros.desde, filtros.hasta),
    dias: diasDelPeriodo(filtros.desde, filtros.hasta),
    filtros: propios,
  };
}

export type ConsultaDeReporte = {
  resultado: ResultadoDeReporte;
  /** «Desde» es posterior a «Hasta»: el reporte no se calculó. */
  periodoInvertido: boolean;
};

/** Una página del reporte, con los totales de todas las páginas (RN-126). */
export async function consultarReporte(
  usuario: ContextoDeUsuario,
  reporte: Reporte,
  parametros: ParametrosDeReporte,
): Promise<ConsultaDeReporte> {
  exigirPermiso(usuario, PERMISO_DE_REPORTES);
  if (periodoInvertido(parametros.filtros)) {
    const totales = sumarColumnas([], columnasTotalizadas(reporte));
    return { periodoInvertido: true, resultado: { filas: [], total: 0, totales } };
  }
  const entrada = await entradaDelReporte(usuario, reporte, parametros);
  const resultado = await reporte.ejecutar(
    entrada,
    { clave: parametros.orden, direccion: parametros.direccion },
    { saltar: (parametros.pagina - 1) * parametros.tamano, tomar: parametros.tamano },
  );
  return { periodoInvertido: false, resultado };
}

export type OpcionesDeReporte = {
  regiones: Opcion[];
  unidades: Opcion[];
  /** Las opciones de cada filtro propio de lista o de registro, por su clave. */
  propias: Readonly<Record<string, Opcion[]>>;
};

/**
 * Opciones del panel de parámetros: las regiones y las unidades del alcance de `reportes.ver`,
 * también las desactivadas, que pueden tener historia, y las de los filtros propios del reporte.
 */
export async function opcionesDeReporte(
  usuario: ContextoDeUsuario,
  reporte: Reporte,
): Promise<OpcionesDeReporte> {
  exigirPermiso(usuario, PERMISO_DE_REPORTES);
  const [unidades, ...listas] = await Promise.all([
    db.unidadOrganizacional.findMany({
      where: unidadesEnAlcance(usuario, PERMISO_DE_REPORTES),
      orderBy: { codigo: 'asc' },
      select: { id: true, codigo: true, nombre: true, regionCodigo: true },
    }),
    ...reporte.filtros.map((filtro) =>
      filtro.tipo === 'texto' ? Promise.resolve([]) : filtro.opciones(usuario),
    ),
  ]);
  const regionesDelAlcance = new Set(unidades.map((unidad) => unidad.regionCodigo));
  return {
    regiones: REGIONES.filter((region) => regionesDelAlcance.has(region.codigo)).map((region) => ({
      valor: region.codigo,
      etiqueta: region.nombre,
    })),
    unidades: unidades.map((unidad) => ({
      valor: unidad.id,
      etiqueta: `${unidad.codigo} · ${unidad.nombre}`,
    })),
    propias: Object.fromEntries(
      reporte.filtros.map((filtro, indice) => [filtro.clave, listas[indice] ?? []]),
    ),
  };
}

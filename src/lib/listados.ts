import { z } from 'zod';

import { leerDia } from './fechas';

/**
 * Parámetros de los listados (docs/06-modulos-y-pantallas.md, regla 3).
 *
 * La búsqueda, la página, el tamaño, el orden y los filtros viajan en la URL, para poder compartir
 * el enlace. El servidor los valida con Zod contra una lista cerrada (docs/08-seguridad.md, sección
 * 4): un valor desconocido vuelve al valor por defecto y nunca llega a la consulta.
 */

export const TAMANOS_DE_PAGINA = [10, 25, 50] as const;
export const TAMANO_DE_PAGINA_POR_DEFECTO = 25;
export const LARGO_MAXIMO_DE_BUSQUEDA = 100;

export type Direccion = 'asc' | 'desc';

/** Parámetros de búsqueda tal como los entrega Next.js a una página. */
export type ParametrosDeBusqueda = Record<string, string | string[] | undefined>;

/**
 * Un filtro de la URL: una lista cerrada de valores permitidos, texto libre (recortado como la
 * búsqueda), un día escrito «aaaa-mm-dd», que la consulta lee en hora de Chile, o el identificador
 * (UUID) de un registro, como un proveedor o una unidad: la consulta lo busca dentro del alcance del
 * usuario, y uno ajeno no devuelve nada.
 */
export type TipoDeFiltro = readonly string[] | 'texto' | 'dia' | 'identificador';

export type ConfiguracionDeListado<O extends string, F extends string> = {
  /** Columnas por las que se puede ordenar. */
  ordenes: readonly [O, ...O[]];
  ordenPorDefecto: O;
  direccionPorDefecto?: Direccion;
  /** Valores permitidos de cada filtro, o su tipo si es texto libre o un día. */
  filtros?: Readonly<Record<F, TipoDeFiltro>>;
};

export type ParametrosDeListado<O extends string, F extends string> = {
  busqueda: string;
  pagina: number;
  tamano: number;
  orden: O;
  direccion: Direccion;
  filtros: Partial<Record<F, string>>;
};

function primerValor(valor: string | string[] | undefined): string | undefined {
  return Array.isArray(valor) ? valor[0] : valor;
}

/** Un parámetro de la URL: si viene repetido, vale el primero. */
function parametro<T extends z.ZodType>(esquema: T) {
  return z.preprocess((valor) => (Array.isArray(valor) ? (valor as unknown[])[0] : valor), esquema);
}

const textoLibre = z.string().transform((texto) => texto.trim().slice(0, LARGO_MAXIMO_DE_BUSQUEDA));

/** Esquema del valor de un filtro según su tipo. */
function esquemaDeFiltro(tipo: TipoDeFiltro): z.ZodType<string> {
  if (tipo === 'texto') return textoLibre;
  if (tipo === 'dia') return z.string().refine((texto) => leerDia(texto) !== null);
  if (tipo === 'identificador') return z.uuid();
  return z.string().refine((texto) => tipo.includes(texto));
}

/** Lee y valida los parámetros de un listado. Lo desconocido o inválido toma el valor por defecto. */
export function leerParametrosDeListado<O extends string, F extends string = never>(
  parametros: ParametrosDeBusqueda,
  configuracion: ConfiguracionDeListado<O, F>,
): ParametrosDeListado<O, F> {
  const esquema = z.object({
    q: parametro(textoLibre).catch(''),
    pagina: parametro(z.coerce.number().int().min(1)).catch(1),
    tamano: parametro(
      z.coerce
        .number()
        .refine((tamano) => (TAMANOS_DE_PAGINA as readonly number[]).includes(tamano)),
    ).catch(TAMANO_DE_PAGINA_POR_DEFECTO),
    orden: parametro(z.enum(configuracion.ordenes)).catch(configuracion.ordenPorDefecto),
    dir: parametro(z.enum(['asc', 'desc'])).catch(configuracion.direccionPorDefecto ?? 'asc'),
  });
  const leidos = esquema.parse(parametros);

  const filtros: Partial<Record<F, string>> = {};
  const tipos = (configuracion.filtros ?? {}) as Readonly<Record<F, TipoDeFiltro>>;
  for (const clave of Object.keys(tipos) as F[]) {
    const resultado = parametro(esquemaDeFiltro(tipos[clave])).safeParse(parametros[clave]);
    // Un texto vacío es lo mismo que no filtrar.
    if (resultado.success && resultado.data !== '') filtros[clave] = resultado.data;
  }

  return {
    busqueda: leidos.q,
    pagina: leidos.pagina,
    tamano: leidos.tamano,
    orden: leidos.orden as O,
    direccion: leidos.dir,
    filtros,
  };
}

export type Paginacion = {
  total: number;
  totalDePaginas: number;
  /** Página que se muestra: la pedida, dentro del rango que existe. */
  pagina: number;
  /** Posición del primer y del último resultado de la página (0 si no hay resultados). */
  desde: number;
  hasta: number;
  anterior: number | null;
  siguiente: number | null;
  /** Números de página que se ofrecen; `null` marca un salto («…»). */
  paginas: (number | null)[];
};

/** Calcula los datos de la paginación de un listado. */
export function calcularPaginacion(total: number, pagina: number, tamano: number): Paginacion {
  const totalDePaginas = Math.max(1, Math.ceil(total / tamano));
  const actual = Math.min(Math.max(1, pagina), totalDePaginas);

  // La primera, la última, la actual y sus vecinas; un salto entre las que no son consecutivas.
  const visibles = [...new Set([1, actual - 1, actual, actual + 1, totalDePaginas])]
    .filter((numero) => numero >= 1 && numero <= totalDePaginas)
    .sort((a, b) => a - b);
  const paginas: (number | null)[] = [];
  let anteriorVisible = 0;
  for (const numero of visibles) {
    if (anteriorVisible > 0 && numero - anteriorVisible > 1) paginas.push(null);
    paginas.push(numero);
    anteriorVisible = numero;
  }

  return {
    total,
    totalDePaginas,
    pagina: actual,
    desde: total === 0 ? 0 : (actual - 1) * tamano + 1,
    hasta: Math.min(actual * tamano, total),
    anterior: actual > 1 ? actual - 1 : null,
    siguiente: actual < totalDePaginas ? actual + 1 : null,
    paginas,
  };
}

/**
 * Enlace del listado con los parámetros actuales y los cambios pedidos. Un cambio nulo o vacío
 * quita el parámetro de la URL.
 */
export function enlaceDeListado(
  ruta: string,
  parametros: ParametrosDeBusqueda,
  cambios: Record<string, string | number | null>,
): string {
  const consulta = new URLSearchParams();
  for (const [clave, valor] of Object.entries(parametros)) {
    const texto = primerValor(valor);
    if (texto) consulta.set(clave, texto);
  }
  for (const [clave, valor] of Object.entries(cambios)) {
    if (valor === null || valor === '') consulta.delete(clave);
    else consulta.set(clave, String(valor));
  }
  const texto = consulta.toString();
  return texto ? `${ruta}?${texto}` : ruta;
}

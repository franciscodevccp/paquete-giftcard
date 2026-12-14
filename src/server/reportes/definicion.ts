import type { Prisma } from '@/generated/prisma/client';
import type { Dia } from '@/lib/fechas';
import { esColumnaNumerica, type TipoDeColumna, type ValorDeCelda } from '@/lib/reportes';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';

/**
 * Motor de reportes (T9.1; docs/05-reglas-de-negocio.md, sección 10, y docs/06-modulos-y-pantallas.md,
 * «10. Reportes»). Cada reporte es una definición declarativa: su nombre, la fecha a la que se
 * aplica el período, sus filtros propios, sus columnas con sus totales y su consulta. El motor pone
 * lo común a todos: el permiso y el alcance de `reportes.ver`, los filtros de período, región y
 * unidad (H.8, H.9, H.10), el orden, la paginación, la fila de totales y la pantalla. Agregar un
 * reporte nuevo requiere solo su definición y su lugar en src/server/reportes/catalogo.ts.
 */

export type Opcion = { valor: string; etiqueta: string };

/** Una columna de un reporte: su título, su tipo de dato y cómo se lee de cada fila. */
export type ColumnaDeReporte<F> = {
  /** Clave fija de la columna: la usan el orden en la URL, los totales y las exportaciones. */
  clave: string;
  /** Título de la columna, con las palabras de las bases. */
  titulo: string;
  tipo: TipoDeColumna;
  valor: (fila: F) => ValorDeCelda;
  /** El reporte se puede ordenar por esta columna. */
  ordenable?: boolean;
  /** La fila de totales suma esta columna (RN-126). Solo cantidades y montos. */
  totalizar?: boolean;
  /** Dirección de la ficha a la que lleva la celda, por ejemplo la de la tarjeta. */
  enlace?: (fila: F) => string | null;
};

/**
 * Un filtro propio del reporte, además de los comunes de período, región y unidad: una lista cerrada
 * de códigos (`lista`), como los estados; el identificador de un registro elegido de una lista
 * (`registro`), como un proveedor; o un texto libre. Las opciones las lee la definición con el
 * usuario, para ofrecer solo las de su alcance. El motor valida el valor de la URL antes de
 * entregarlo a la consulta.
 */
export type FiltroDeReporte = { etiqueta: string } & (
  | {
      tipo: 'lista';
      valores: readonly string[];
      opciones: (usuario: ContextoDeUsuario) => Promise<Opcion[]>;
    }
  | { tipo: 'registro'; opciones: (usuario: ContextoDeUsuario) => Promise<Opcion[]> }
  | { tipo: 'texto' }
);

/** La fecha de referencia del reporte (docs/05, sección 10), a la que se aplica el período. */
export type PeriodoDeReporte = {
  /** Cómo se nombra en la pantalla, con su artículo: «la fecha de adquisición». */
  referencia: string;
  /**
   * `dia`: una fecha sin hora (`@db.Date`); `instante`: una fecha y hora; `movimiento`: cada
   * movimiento con su propia fecha, sin hora o con hora, como en los resúmenes de H.8 a H.10, que
   * aplican `periodos` en lugar de `periodo`.
   */
  tipo: 'dia' | 'instante' | 'movimiento';
};

/** Los parámetros comunes a todos los reportes, como vienen en la URL. */
export type ParametroComun = 'desde' | 'hasta' | 'region' | 'unidad';

export type DireccionDeOrden = 'asc' | 'desc';

export type OrdenDeReporte = { clave: string; direccion: DireccionDeOrden };

/** Una página del reporte. Null pide todas las filas, como lo hará la exportación. */
export type PaginaDeReporte = { saltar: number; tomar: number } | null;

/** Lo que el motor entrega a la consulta de un reporte: el alcance y los parámetros ya validados. */
export type EntradaDeReporte<X extends string = string> = {
  usuario: ContextoDeUsuario;
  /**
   * Unidades que entran al reporte: las del alcance de `reportes.ver`, con la región y la unidad
   * elegidas (la unidad incluye las que dependen de ella). La definición lo aplica a su unidad de
   * referencia, por ejemplo `{ unidadCustodia: entrada.unidades }`.
   */
  unidades: Prisma.UnidadOrganizacionalWhereInput;
  /**
   * El período sobre la fecha de referencia del reporte, o undefined si no se eligió. Un reporte de
   * `movimiento` no tiene una sola fecha de referencia: usa `periodos`.
   */
  periodo: Prisma.DateTimeFilter | undefined;
  /**
   * El mismo período para cada clase de fecha, para los reportes que suman movimientos con fechas
   * distintas (H.8 a H.10): `dia` para una fecha sin hora, como la de adquisición, e `instante` para
   * una fecha y hora, como la de asignación. Undefined si no se eligió.
   */
  periodos: {
    dia: Prisma.DateTimeFilter | undefined;
    instante: Prisma.DateTimeFilter | undefined;
  };
  /** Los días elegidos, para los reportes que arman una fila por mes (H.8). */
  dias: { desde: Dia | null; hasta: Dia | null };
  /**
   * Los parámetros comunes elegidos, ya validados, como vienen en la URL: para los enlaces que
   * llevan a otro reporte con los mismos parámetros.
   */
  comunes: Readonly<Partial<Record<ParametroComun, string>>>;
  /** Los filtros propios del reporte que se eligieron, ya validados. */
  filtros: Readonly<Partial<Record<X, string>>>;
};

/** Lo que devuelve la consulta de un reporte de detalle: una página y los totales de todas. */
export type DatosDeDetalle<F> = {
  filas: readonly F[];
  /** Filas que dan los parámetros, en todas las páginas. */
  total: number;
  /** La suma de cada columna que se totaliza, en todas las páginas. */
  totales: Readonly<Record<string, number>>;
};

type DefinicionComun<F, X extends string> = {
  /** Parte de la dirección del reporte, `/reportes/<clave>`: minúsculas, números y guiones. */
  clave: string;
  /** Nombre exacto de las bases (RN-124). */
  titulo: string;
  /** Qué muestra, en una o dos frases, para la pantalla y el índice de reportes. */
  descripcion: string;
  /** Requisitos que cubre, por ejemplo `['H.1']`. */
  requisitos: readonly string[];
  periodo: PeriodoDeReporte;
  filtros?: Readonly<Record<X, FiltroDeReporte>>;
  /** La primera columna nombra la fila: no se totaliza. */
  columnas: readonly ColumnaDeReporte<F>[];
  ordenPorDefecto: OrdenDeReporte;
  /** Identifica la fila entre las del reporte: la tarjeta, la unidad o el mes. */
  claveDeFila: (fila: F) => string;
};

/**
 * Un reporte de detalle tiene una fila por registro, como las tarjetas asignadas: su consulta
 * ordena y pagina en la base, y calcula los totales de todas las filas.
 */
export type DefinicionDeDetalle<F, X extends string = never> = DefinicionComun<F, X> & {
  tipo: 'detalle';
  consultar: (
    entrada: EntradaDeReporte<X>,
    orden: OrdenDeReporte,
    pagina: PaginaDeReporte,
  ) => Promise<DatosDeDetalle<F>>;
};

/**
 * Un reporte de resumen tiene una fila por grupo, como una unidad o un mes: su consulta devuelve
 * todos los grupos, y el motor los ordena, los pagina y suma los totales.
 */
export type DefinicionDeResumen<F, X extends string = never> = DefinicionComun<F, X> & {
  tipo: 'resumen';
  resumir: (entrada: EntradaDeReporte<X>) => Promise<readonly F[]>;
};

export type DefinicionDeReporte<F, X extends string = never> =
  DefinicionDeDetalle<F, X> | DefinicionDeResumen<F, X>;

/** Una columna, sin sus funciones: lo que necesitan la pantalla y las exportaciones. */
export type ColumnaDelReporte = {
  clave: string;
  titulo: string;
  tipo: TipoDeColumna;
  ordenable: boolean;
  totalizar: boolean;
};

export type FiltroDelReporte = { clave: string } & FiltroDeReporte;

/** Una fila del resultado: sus celdas por clave de columna, y los enlaces de las que llevan a una ficha. */
export type FilaDeReporte = {
  clave: string;
  celdas: Readonly<Record<string, ValorDeCelda>>;
  enlaces: Readonly<Record<string, string>>;
};

export type ResultadoDeReporte = {
  /** Las filas de la página pedida, o todas si no se pidió una. */
  filas: readonly FilaDeReporte[];
  /** Filas en todas las páginas. */
  total: number;
  /** La fila de totales: la suma de cada columna que se totaliza, en todas las páginas. */
  totales: Readonly<Record<string, number>>;
};

/** Un reporte listo para el catálogo, la pantalla y las exportaciones. Lo arma `definirReporte`. */
export type Reporte = {
  tipo: 'detalle' | 'resumen';
  clave: string;
  titulo: string;
  descripcion: string;
  requisitos: readonly string[];
  periodo: PeriodoDeReporte;
  filtros: readonly FiltroDelReporte[];
  columnas: readonly ColumnaDelReporte[];
  ordenPorDefecto: OrdenDeReporte;
  ejecutar: (
    entrada: EntradaDeReporte,
    orden: OrdenDeReporte,
    pagina: PaginaDeReporte,
  ) => Promise<ResultadoDeReporte>;
};

/**
 * Parámetros de la URL que usa el motor en todos los reportes: un filtro propio no puede llamarse
 * igual. `q` queda reservado aunque los reportes no tengan búsqueda.
 */
export const PARAMETROS_DEL_MOTOR = [
  'desde',
  'hasta',
  'region',
  'unidad',
  'q',
  'pagina',
  'tamano',
  'orden',
  'dir',
] as const;

const CLAVE_DE_REPORTE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CLAVE_DE_FILTRO = /^[a-z][a-zA-Z0-9]*$/;

/** Rechaza una definición mal armada al cargarla: así el error aparece en las pruebas, no en la pantalla. */
function exigirDefinicionValida<F, X extends string>(definicion: DefinicionDeReporte<F, X>): void {
  const error = (problema: string) =>
    new Error(`La definición del reporte «${definicion.clave}» no sirve: ${problema}`);
  const { columnas } = definicion;

  if (!CLAVE_DE_REPORTE.test(definicion.clave)) {
    throw error('la clave debe tener solo minúsculas, números y guiones');
  }
  const [primera] = columnas;
  if (!primera) throw error('no tiene columnas');
  const claves = columnas.map((columna) => columna.clave);
  if (new Set(claves).size !== claves.length) throw error('repite la clave de una columna');
  if (primera.totalizar) throw error('la primera columna nombra la fila y no se totaliza');
  for (const columna of columnas) {
    if (columna.totalizar && !esColumnaNumerica(columna.tipo)) {
      throw error(`la columna «${columna.clave}» no es una cantidad ni un monto`);
    }
  }
  if (!columnas.some((columna) => columna.totalizar)) {
    throw error('todo reporte muestra totales (RN-126), y ninguna columna se totaliza');
  }
  const porDefecto = columnas.find((columna) => columna.clave === definicion.ordenPorDefecto.clave);
  if (!porDefecto?.ordenable) throw error('el orden por defecto no es una columna ordenable');
  for (const clave of Object.keys(definicion.filtros ?? {})) {
    if (
      !CLAVE_DE_FILTRO.test(clave) ||
      (PARAMETROS_DEL_MOTOR as readonly string[]).includes(clave)
    ) {
      throw error(`el filtro «${clave}» no puede llamarse así`);
    }
  }
}

const COMPARADOR = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

/** El valor con que se ordena una celda. */
function valorParaOrdenar(valor: Exclude<ValorDeCelda, null>): number | string {
  if (valor instanceof Date) return valor.getTime();
  if (typeof valor === 'number' || typeof valor === 'string') return valor;
  return valor.etiqueta;
}

/**
 * Ordena las filas por una columna: los números y las fechas por su valor, y los textos como en un
 * diccionario en español. Las celdas sin dato van al final en los dos sentidos, y las filas iguales
 * conservan el orden en que llegaron.
 */
export function ordenarFilas(
  filas: readonly FilaDeReporte[],
  orden: OrdenDeReporte,
): FilaDeReporte[] {
  const sentido = orden.direccion === 'asc' ? 1 : -1;
  return [...filas].sort((a, b) => {
    const x = a.celdas[orden.clave] ?? null;
    const y = b.celdas[orden.clave] ?? null;
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    const [primero, segundo] = [valorParaOrdenar(x), valorParaOrdenar(y)];
    if (typeof primero === 'number' && typeof segundo === 'number') {
      return sentido * (primero - segundo);
    }
    return sentido * COMPARADOR.compare(String(primero), String(segundo));
  });
}

/** La suma de cada columna en todas las filas: la fila de totales de un reporte de resumen. */
export function sumarColumnas(
  filas: readonly FilaDeReporte[],
  claves: readonly string[],
): Record<string, number> {
  return Object.fromEntries(
    claves.map((clave) => [
      clave,
      filas.reduce((suma, fila) => {
        const valor = fila.celdas[clave];
        return typeof valor === 'number' ? suma + valor : suma;
      }, 0),
    ]),
  );
}

/** Las claves de las columnas que se totalizan. */
export function columnasTotalizadas(reporte: Pick<Reporte, 'columnas'>): string[] {
  return reporte.columnas.filter((columna) => columna.totalizar).map((columna) => columna.clave);
}

/**
 * Arma un reporte a partir de su definición: lo valida, y le da la forma común que usan el
 * catálogo, la pantalla y las exportaciones, con las filas ya convertidas en celdas.
 */
export function definirReporte<F, X extends string = never>(
  definicion: DefinicionDeReporte<F, X>,
): Reporte {
  exigirDefinicionValida(definicion);
  const { columnas } = definicion;
  const totalizadas = columnas
    .filter((columna) => columna.totalizar)
    .map((columna) => columna.clave);
  const filtros = Object.entries(definicion.filtros ?? {}) as [X, FiltroDeReporte][];

  const aFila = (fila: F): FilaDeReporte => {
    const celdas: Record<string, ValorDeCelda> = {};
    const enlaces: Record<string, string> = {};
    for (const columna of columnas) {
      celdas[columna.clave] = columna.valor(fila);
      const enlace = columna.enlace?.(fila);
      if (enlace) enlaces[columna.clave] = enlace;
    }
    return { clave: definicion.claveDeFila(fila), celdas, enlaces };
  };

  return {
    tipo: definicion.tipo,
    clave: definicion.clave,
    titulo: definicion.titulo,
    descripcion: definicion.descripcion,
    requisitos: definicion.requisitos,
    periodo: definicion.periodo,
    filtros: filtros.map(([clave, filtro]) => ({ clave, ...filtro })),
    columnas: columnas.map((columna) => ({
      clave: columna.clave,
      titulo: columna.titulo,
      tipo: columna.tipo,
      ordenable: columna.ordenable ?? false,
      totalizar: columna.totalizar ?? false,
    })),
    ordenPorDefecto: definicion.ordenPorDefecto,

    async ejecutar(entrada, orden, pagina) {
      // El motor ya validó los filtros contra los de esta definición.
      const propia = entrada as EntradaDeReporte<X>;
      if (definicion.tipo === 'detalle') {
        const datos = await definicion.consultar(propia, orden, pagina);
        const totales: Record<string, number> = {};
        for (const clave of totalizadas) {
          const total = datos.totales[clave];
          if (total === undefined) {
            throw new Error(
              `La consulta del reporte «${definicion.clave}» no devolvió el total de «${clave}».`,
            );
          }
          totales[clave] = total;
        }
        return { filas: datos.filas.map(aFila), total: datos.total, totales };
      }
      const filas = (await definicion.resumir(propia)).map(aFila);
      const ordenadas = ordenarFilas(filas, orden);
      return {
        filas: pagina ? ordenadas.slice(pagina.saltar, pagina.saltar + pagina.tomar) : ordenadas,
        total: filas.length,
        totales: sumarColumnas(filas, totalizadas),
      };
    },
  };
}

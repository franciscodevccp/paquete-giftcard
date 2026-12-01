/**
 * Lógica de `pnpm requisitos`: compara los ID de requisitos de docs/01 y docs/02 con los nombres
 * de las pruebas. Una prueba cubre un requisito cuando su nombre empieza con el ID, por ejemplo
 * `E.8 rechaza un gasto que supera el saldo disponible`.
 */

const PATRON_FILA_OBLIGATORIO = /^\|\s*([A-L]\.\d+)\s*\|/;
const PATRON_ID_OPCIONAL = /^O\.\d+$/;
const PATRON_IDS_AL_INICIO = /^((?:[A-LO]\.\d+[\s,]+)+)/;

/**
 * Llamadas a `test`, `it` y `describe` con su cadena de modificadores (`test.describe.skip`) y el
 * nombre entre comillas simples, dobles o invertidas.
 */
const PATRON_PRUEBA =
  /\b(?:test|it|describe)((?:\.[A-Za-z]+)*)\s*\(\s*(['"`])((?:\\.|(?!\2)[^\\])*?)\2/g;

/** Modificadores que dejan la prueba activa. `skip`, `todo` y `fixme` no cuentan como cobertura. */
const MODIFICADORES_ACTIVOS = new Set([
  'only',
  'concurrent',
  'sequential',
  'serial',
  'parallel',
  'describe',
  'fail',
  'fails',
]);

function lineas(texto: string): string[] {
  return texto.split(/\r?\n/);
}

function celdas(fila: string): string[] {
  return fila
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((celda) => celda.trim());
}

/** ID de los requisitos obligatorios: filas de tabla que empiezan con `| A.1 |` (docs/01). */
export function extraerObligatorios(markdown: string): string[] {
  const ids: string[] = [];
  for (const linea of lineas(markdown)) {
    const id = PATRON_FILA_OBLIGATORIO.exec(linea)?.[1];
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** ID de las opcionales que se ofrecen: filas de la tabla de docs/02 con «Se ofrece» en «Sí». */
export function extraerOpcionalesOfrecidas(markdown: string): string[] {
  const ids: string[] = [];
  let columnaSeOfrece = -1;
  for (const linea of lineas(markdown)) {
    if (!linea.trim().startsWith('|')) {
      columnaSeOfrece = -1;
      continue;
    }
    const fila = celdas(linea);
    const primera = fila[0] ?? '';
    if (primera === 'ID' && fila.includes('Se ofrece')) {
      columnaSeOfrece = fila.indexOf('Se ofrece');
      continue;
    }
    if (columnaSeOfrece < 0 || !PATRON_ID_OPCIONAL.test(primera)) continue;
    const seOfrece = (fila[columnaSeOfrece] ?? '').replaceAll('*', '').trim().toLowerCase();
    if ((seOfrece === 'sí' || seOfrece === 'si') && !ids.includes(primera)) ids.push(primera);
  }
  return ids;
}

/** Nombres de las pruebas activas de un archivo de pruebas. */
export function extraerNombresDePruebas(codigo: string): string[] {
  const nombres: string[] = [];
  for (const [, cadena = '', , nombre = ''] of codigo.matchAll(PATRON_PRUEBA)) {
    const modificadores = cadena.split('.').filter((parte) => parte !== '');
    if (modificadores.every((modificador) => MODIFICADORES_ACTIVOS.has(modificador))) {
      nombres.push(nombre);
    }
  }
  return nombres;
}

/** ID al inicio del nombre: «E.8 RN-37 rechaza…» da `['E.8']`; «C.8 C.9 muestra…» da los dos. */
export function idsAlInicio(nombre: string): string[] {
  const prefijo = PATRON_IDS_AL_INICIO.exec(`${nombre.trim()} `)?.[1] ?? '';
  return prefijo.split(/[\s,]+/).filter((id) => id !== '');
}

/** Orden natural de los ID: por letra y luego por número (A.2 antes que A.10). */
export function ordenarIds(ids: Iterable<string>): string[] {
  return [...ids].sort((a, b) => {
    const [letraA = '', numeroA = '0'] = a.split('.');
    const [letraB = '', numeroB = '0'] = b.split('.');
    return letraA === letraB ? Number(numeroA) - Number(numeroB) : letraA.localeCompare(letraB);
  });
}

export function agruparPorLetra(ids: readonly string[]): Map<string, string[]> {
  const grupos = new Map<string, string[]>();
  for (const id of ordenarIds(ids)) {
    const letra = id.split('.')[0] ?? '';
    grupos.set(letra, [...(grupos.get(letra) ?? []), id]);
  }
  return grupos;
}

export type Cobertura = {
  /** Requisitos sin ninguna prueba que empiece con su ID, en el orden de los documentos. */
  sinPrueba: string[];
  /** ID usados en pruebas que no existen en los documentos (probable error de tipeo). */
  desconocidos: string[];
};

export function calcularCobertura(
  requisitos: readonly string[],
  idsConPrueba: ReadonlySet<string>,
): Cobertura {
  const conocidos = new Set(requisitos);
  return {
    sinPrueba: requisitos.filter((id) => !idsConPrueba.has(id)),
    desconocidos: ordenarIds([...idsConPrueba].filter((id) => !conocidos.has(id))),
  };
}

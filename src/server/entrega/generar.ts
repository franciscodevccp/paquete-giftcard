import path from 'node:path';

import { formatearEntero, formatearFechaHora } from '@/lib/formato';
import { eventoDeLaPlataforma, registrarEnBitacora } from '@/server/auditoria/bitacora';
import { verificarCadena, type ResultadoDeVerificacion } from '@/server/auditoria/cadena';
import { db } from '@/server/db';
import { entorno } from '@/server/entorno';

import { Paquete } from './archivos';
import {
  COLUMNAS_EXCLUIDAS,
  entregarBaseDeDatos,
  prepararLecturaDeLaBase,
  TABLAS_EXCLUIDAS,
  type ResumenDeLaBase,
} from './base-de-datos';
import { entregarBitacoras } from './bitacoras';
import { lineaCsv, marcaDeChile } from './csv';
import { entregarDocumentos, leerDocumentos, VINCULOS_DEL_DOCUMENTO } from './documentos';
import { entregarReportes } from './reportes';

/**
 * Entrega de información al término del contrato (K.23 a K.27): una carpeta con la base de datos en
 * SQL y en CSV, los documentos con su índice, los reportes históricos y las bitácoras, y la huella de
 * cada archivo. La base, los datos de los documentos y las bitácoras salen de una misma foto de la
 * base: una transacción de solo lectura con lectura repetible. La genera `scripts/exportar-todo.ts`
 * (docs/operacion/entrega-de-informacion.md).
 */

export const RUTA_DEL_INDICE = 'indice-de-archivos.csv';
export const RUTA_DE_LAS_SUMAS = 'sumas-sha256.txt';
export const RUTA_DEL_LEEME = 'LEEME.txt';

/** Lo que puede tardar la foto de la base, con cientos de miles de filas. */
const PLAZO_DE_LA_LECTURA = 12 * 60 * 60 * 1000;

const AMBIENTES: Readonly<Record<string, string>> = {
  desarrollo: 'desarrollo',
  demo: 'demostración, con datos ficticios',
  produccion: 'producción',
};

export type OpcionesDeLaEntrega = {
  /** Carpeta donde se crea la del paquete, `entrega-aaaa-mm-dd-hhmm`. */
  destino: string;
  ahora?: Date;
  /** Los CSV de las tablas traen cada texto exacto, sin neutralizar las fórmulas (docs/08). */
  valoresExactos?: boolean;
};

export type ResultadoDeLaEntrega = {
  carpeta: string;
  archivos: number;
  bytes: number;
  /** Huella SHA-256 de `indice-de-archivos.csv`: se informa aparte al entregar el paquete. */
  huellaDelIndice: string;
  tablas: number;
  filas: number;
  documentos: number;
  reportes: number;
  informes: number;
  eventos: number;
  accesos: number;
  movimientos: number;
  cadena: ResultadoDeVerificacion;
  problemas: string[];
};

function cantidad(valor: number, singular: string, plural: string): string {
  return `${formatearEntero(valor)} ${valor === 1 ? singular : plural}`;
}

type DatosDelLeeme = {
  generado: string;
  ambiente: string;
  base: ResumenDeLaBase;
  filas: number;
  documentos: number;
  reportes: number;
  informes: number;
  eventos: number;
  accesos: number;
  movimientos: number;
  cadena: ResultadoDeVerificacion;
  valoresExactos: boolean;
  problemas: readonly string[];
};

function leeme(datos: DatosDelLeeme): string {
  const excluidas = datos.base.excluidas.map(
    (tabla) =>
      `- La tabla ${tabla}: ${TABLAS_EXCLUIDAS[tabla] ?? 'no es información del Servicio'}.`,
  );
  const omitidas = Object.entries(COLUMNAS_EXCLUIDAS).map(
    ([tabla, columnas]) =>
      `- Las columnas ${columnas.join(', ')} de la tabla ${tabla}: guardan el hash de la contraseña y los códigos de acceso de cada cuenta. Para volver a ingresar, cada persona define una contraseña nueva.`,
  );
  const cadena = datos.cadena.integra
    ? `íntegra: sus ${cantidad(datos.cadena.eventos, 'evento cuadra', 'eventos cuadran')} con su huella.`
    : `alterada desde el evento ${datos.cadena.primerEventoAlterado ?? 'final'} (ver «Problemas encontrados»).`;
  const carpetas = VINCULOS_DEL_DOCUMENTO.flatMap((vinculo) =>
    vinculo.carpeta === null ? [] : [vinculo.carpeta],
  ).join(', ');
  return [
    'PLATAFORMA DE GESTIÓN DE TARJETAS GIFT CARD',
    'Entrega de información al término del contrato',
    '',
    `Generada el ${datos.generado} (hora de Chile), desde PostgreSQL ${datos.base.version}.`,
    `Ambiente: ${datos.ambiente}.`,
    '',
    'CONTENIDO',
    '- base-de-datos/esquema-y-datos.sql: la estructura y los datos de la base, en SQL. Se carga en una base vacía de PostgreSQL 18 o posterior con: psql --set ON_ERROR_STOP=1 --dbname <base> --file esquema-y-datos.sql',
    `- base-de-datos/tablas/: un CSV por tabla, con el nombre de cada columna en la primera línea: ${cantidad(datos.base.tablas.length, 'tabla', 'tablas')} y ${cantidad(datos.filas, 'fila', 'filas')}. base-de-datos/tablas.csv dice cuántas filas tiene cada una.`,
    `- documentos/: ${cantidad(datos.documentos, 'documento', 'documentos')}, cada uno en la carpeta del registro al que pertenece (${carpetas}). documentos/indice.csv vincula cada archivo con su registro y dice si coincide con su huella.`,
    `- reportes/: cada reporte de la plataforma por año, en Excel y en PDF (${cantidad(datos.reportes, 'archivo', 'archivos')}), y ${cantidad(datos.informes, 'informe mensual', 'informes mensuales')} de disponibilidad en PDF.`,
    `- bitacoras/: la bitácora de auditoría completa (${cantidad(datos.eventos, 'evento', 'eventos')}), el registro de accesos (${cantidad(datos.accesos, 'acceso', 'accesos')}) y la trazabilidad de las tarjetas, con cada uno de sus movimientos (${cantidad(datos.movimientos, 'movimiento', 'movimientos')}), en CSV.`,
    '- indice-de-archivos.csv: cada archivo del paquete, con su tamaño y su huella SHA-256. sumas-sha256.txt trae las mismas huellas, para comprobarlas con: sha256sum -c sumas-sha256.txt',
    '',
    'FORMATO DE LOS CSV',
    '- UTF-8 sin BOM, separados por comas y con CRLF al final de cada línea (RFC 4180).',
    '- Un valor nulo va vacío y sin comillas, y un texto vacío va entre comillas, como en COPY ... CSV de PostgreSQL.',
    '- Las fechas y horas de las tablas van en UTC. Las de los índices y las bitácoras, en hora de Chile.',
    datos.valoresExactos
      ? '- Los CSV de las tablas traen cada texto exacto. En los índices y las bitácoras, un texto que empieza con =, +, -, @, una tabulación o un retorno lleva un apóstrofo delante, para que una planilla no lo lea como fórmula.'
      : '- Un texto que empieza con =, +, -, @, una tabulación o un retorno lleva un apóstrofo delante, para que una planilla no lo lea como fórmula. El archivo SQL trae cada texto exacto.',
    '- Para abrirlos en Excel: Datos > Obtener datos > Desde texto/CSV, con el origen en UTF-8.',
    '',
    'QUÉ NO SE ENTREGA',
    ...excluidas,
    ...omitidas,
    '- Lo que es funcionamiento de la plataforma y no información: los valores por omisión, las funciones, los disparadores, las secuencias, los índices de búsqueda, los privilegios y las colas de trabajos.',
    '',
    'INTEGRIDAD',
    `- Cadena de la bitácora: ${cadena}`,
    '- Cada documento se comparó con su huella SHA-256 al copiarlo (columna «Huella comprobada» de documentos/indice.csv).',
    '- La huella SHA-256 de indice-de-archivos.csv se informa aparte, por otro canal, al entregar el paquete.',
    '',
    'PROBLEMAS ENCONTRADOS',
    ...(datos.problemas.length === 0
      ? ['- Ninguno.']
      : datos.problemas.map((problema) => `- ${problema}`)),
    '',
  ].join('\r\n');
}

export async function generarEntrega({
  destino,
  ahora = new Date(),
  valoresExactos = false,
}: OpcionesDeLaEntrega): Promise<ResultadoDeLaEntrega> {
  const { ENTORNO } = entorno();
  const paquete = await Paquete.crear(path.join(destino, `entrega-${marcaDeChile(ahora)}`));
  const generado = formatearFechaHora(ahora);

  const foto = await db.$transaction(
    async (tx) => {
      await prepararLecturaDeLaBase(tx);
      const base = await entregarBaseDeDatos(tx, paquete, { generado, valoresExactos });
      const documentos = await leerDocumentos(tx);
      const bitacoras = await entregarBitacoras(tx, paquete);
      const cadena = await verificarCadena(tx);
      return { base, documentos, bitacoras, cadena };
    },
    { isolationLevel: 'RepeatableRead', timeout: PLAZO_DE_LA_LECTURA, maxWait: 60_000 },
  );

  const documentos = await entregarDocumentos(foto.documentos, paquete);
  const reportes = await entregarReportes(paquete, { ahora, demo: ENTORNO === 'demo' });
  const problemas = [
    ...(foto.cadena.integra
      ? []
      : [
          `La cadena de la bitácora no cuadra (${foto.cadena.motivo ?? 'sin motivo'}) desde el evento ${foto.cadena.primerEventoAlterado ?? 'final'}.`,
        ]),
    ...documentos.problemas,
    ...reportes.problemas,
  ];
  const filas = foto.base.tablas.reduce((suma, tabla) => suma + tabla.filas, 0);

  await paquete.escribir(
    RUTA_DEL_LEEME,
    leeme({
      generado,
      ambiente: AMBIENTES[ENTORNO] ?? ENTORNO,
      base: foto.base,
      filas,
      documentos: documentos.documentos,
      reportes: reportes.archivos,
      informes: reportes.informes,
      eventos: foto.bitacoras.eventos,
      accesos: foto.bitacoras.accesos,
      movimientos: foto.bitacoras.movimientos,
      cadena: foto.cadena,
      valoresExactos,
      problemas,
    }),
  );

  // Las sumas traen las huellas de todo lo anterior, y el índice, además, la de las sumas: cada
  // archivo del paquete, salvo el índice mismo, cuya huella se informa aparte.
  const enOrden = () =>
    [...paquete.escritos].sort((a, b) => (a.ruta < b.ruta ? -1 : a.ruta > b.ruta ? 1 : 0));
  await paquete.escribir(
    RUTA_DE_LAS_SUMAS,
    enOrden()
      .map((archivo) => `${archivo.sha256}  ${archivo.ruta}\n`)
      .join(''),
  );
  const indice = await paquete.escribir(
    RUTA_DEL_INDICE,
    [
      lineaCsv(['Archivo', 'Tamaño en bytes', 'SHA-256']),
      ...enOrden().map((archivo) =>
        lineaCsv([archivo.ruta, String(archivo.bytes), archivo.sha256]),
      ),
    ].join(''),
  );

  const todos = paquete.escritos;
  const resultado: ResultadoDeLaEntrega = {
    carpeta: paquete.raiz,
    archivos: todos.length,
    bytes: todos.reduce((suma, archivo) => suma + archivo.bytes, 0),
    huellaDelIndice: indice.sha256,
    tablas: foto.base.tablas.length,
    filas,
    documentos: documentos.documentos,
    reportes: reportes.archivos,
    informes: reportes.informes,
    eventos: foto.bitacoras.eventos,
    accesos: foto.bitacoras.accesos,
    movimientos: foto.bitacoras.movimientos,
    cadena: foto.cadena,
    problemas,
  };

  // La entrega queda en la bitácora, a nombre de la plataforma; el evento no entra en el paquete.
  await db.$transaction((tx) =>
    registrarEnBitacora(tx, [
      eventoDeLaPlataforma('soporte', 'EXPORTAR', {
        descripcion: `Generó la entrega de información al término del contrato: ${cantidad(resultado.archivos, 'archivo', 'archivos')}`,
        datosDespues: {
          archivos: resultado.archivos,
          filas,
          documentos: resultado.documentos,
          huella: resultado.huellaDelIndice,
          problemas: problemas.length,
        },
      }),
    ]),
  );
  return resultado;
}

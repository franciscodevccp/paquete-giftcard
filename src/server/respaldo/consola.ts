import { createReadStream, createWriteStream } from 'node:fs';
import { rename, rm } from 'node:fs/promises';
import type { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parseArgs } from 'node:util';

import { formatearFechaHora } from '@/lib/formato';
import { crearAlmacenDeRespaldos } from '@/server/almacenamiento/respaldos';
import { ErrorDeEntorno } from '@/server/entorno';

import { configuracionDeRespaldo } from './entorno';
import { ErrorDeRespaldo } from './errores';
import {
  guardarRespaldo,
  leerRespaldo,
  listarRespaldos,
  TIPOS_DE_RESPALDO,
  verificarRespaldo,
} from './respaldos';

/**
 * Órdenes del respaldo de la base (K.19; docs/operacion/respaldo.md y recuperacion.md). Las ejecuta
 * `src/respaldo.ts`: `pnpm respaldo <orden>` en desarrollo y `node respaldo.mjs <orden>` en el
 * servicio `respaldo` de la DEMO.
 */
export const USO = `Uso: respaldo <orden>

  guardar <diario|manual> [--entrada <archivo>]
      Cifra el volcado de pg_dump --format=custom que llega por la entrada estándar (o en el
      archivo), lo guarda, lo vuelve a leer para verificarlo y aplica la retención.
  listar
      Lista los respaldos guardados, del más reciente al más antiguo.
  verificar <nombre>
      Descifra un respaldo completo y compara sus huellas con las de su ficha.
  leer <nombre> [--salida <archivo>]
      Descifra un respaldo y entrega el volcado por la salida estándar (o en el archivo). Si
      termina con error, el volcado entregado no sirve.`;

export type Consola = {
  /** Variables de entorno: `RESPALDO_CLAVE`, `ALMACEN_PROVEEDOR` y su ubicación. */
  variables: Record<string, string | undefined>;
  /** Entrada estándar: el volcado que recibe `guardar`. */
  entrada: AsyncIterable<Uint8Array>;
  /** Si la entrada estándar es la terminal: entonces `guardar` no tiene volcado que leer. */
  entradaEsTerminal?: boolean;
  /** Salida estándar: los resultados y el volcado que entrega `leer`. */
  salida: Writable;
  /** Salida de errores. */
  errores: Writable;
  ahora?: () => Date;
};

const decimales = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 });

/** Tamaño legible: «850 bytes», «12,3 KB», «4,5 MB». */
export function formatearTamano(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${decimales.format(bytes / 1024)} KB`;
  return `${decimales.format(bytes / (1024 * 1024))} MB`;
}

function escribir(destino: Writable, texto: string): void {
  destino.write(`${texto}\n`);
}

/** Escribe en un archivo nuevo y lo deja con su nombre solo si todo el contenido llegó bien. */
async function escribirArchivo(ruta: string, contenido: AsyncIterable<Uint8Array>): Promise<void> {
  const parcial = `${ruta}.parcial`;
  try {
    await pipeline(contenido, createWriteStream(parcial));
    await rename(parcial, ruta);
  } finally {
    await rm(parcial, { force: true });
  }
}

/** Ejecuta una orden. Devuelve el código de salida del proceso: 0 si terminó bien. */
export async function ejecutarOrden(
  argumentos: readonly string[],
  consola: Consola,
): Promise<number> {
  const { salida, errores } = consola;
  const ahora = consola.ahora ?? (() => new Date());

  let leidos;
  try {
    leidos = parseArgs({
      args: [...argumentos],
      allowPositionals: true,
      options: { entrada: { type: 'string' }, salida: { type: 'string' } },
    });
  } catch (error) {
    escribir(errores, `Argumentos inválidos: ${(error as Error).message}\n\n${USO}`);
    return 2;
  }
  const [orden, argumento, ...sobrantes] = leidos.positionals;
  const { entrada: archivoDeEntrada, salida: archivoDeSalida } = leidos.values;
  const usoIncorrecto = (problema: string) => {
    escribir(errores, `${problema}\n\n${USO}`);
    return 2;
  };
  if (sobrantes.length > 0) return usoIncorrecto(`Sobran argumentos: ${sobrantes.join(' ')}.`);

  try {
    switch (orden) {
      case 'guardar': {
        const tipo = TIPOS_DE_RESPALDO.find((valor) => valor === argumento);
        if (!tipo) return usoIncorrecto('Falta el tipo del respaldo: diario o manual.');
        if (!archivoDeEntrada && consola.entradaEsTerminal) {
          return usoIncorrecto(
            'El volcado llega por la entrada estándar (… | respaldo guardar manual) o con --entrada.',
          );
        }
        const { clave, almacen } = configuracionDeRespaldo(consola.variables);
        const { ficha, borrados, conservados } = await guardarRespaldo({
          almacen: crearAlmacenDeRespaldos(almacen),
          clave,
          tipo,
          volcado: archivoDeEntrada ? createReadStream(archivoDeEntrada) : consola.entrada,
          ahora,
        });
        escribir(salida, `Respaldo ${ficha.nombre} guardado y verificado.`);
        escribir(
          salida,
          `  Volcado: ${formatearTamano(ficha.volcado.bytes)}, SHA-256 ${ficha.volcado.sha256}`,
        );
        escribir(
          salida,
          `  Cifrado: ${formatearTamano(ficha.cifrado.bytes)}, SHA-256 ${ficha.cifrado.sha256}`,
        );
        const quedan =
          conservados === 1 ? 'se conserva 1 respaldo' : `se conservan ${conservados} respaldos`;
        escribir(
          salida,
          borrados.length === 0
            ? `Retención: ${quedan} y no venció ninguno.`
            : `Retención: ${quedan} y se borraron los vencidos: ${borrados.join(', ')}.`,
        );
        return 0;
      }

      case 'listar': {
        if (argumento) return usoIncorrecto(`Sobran argumentos: ${argumento}.`);
        const { almacen } = configuracionDeRespaldo(consola.variables);
        const respaldos = await listarRespaldos(crearAlmacenDeRespaldos(almacen));
        if (respaldos.length === 0) {
          escribir(salida, 'No hay respaldos guardados.');
          return 0;
        }
        escribir(salida, `Respaldos guardados: ${respaldos.length}. Fechas en hora de Chile.`);
        for (const respaldo of respaldos) {
          escribir(
            salida,
            [
              respaldo.nombre.padEnd(24),
              formatearFechaHora(respaldo.fecha),
              formatearTamano(respaldo.bytes).padStart(10),
              respaldo.ficha ? 'verificado' : 'sin verificar',
            ].join('   '),
          );
        }
        return 0;
      }

      case 'verificar': {
        if (!argumento) return usoIncorrecto('Falta el nombre del respaldo.');
        const { clave, almacen } = configuracionDeRespaldo(consola.variables);
        const respaldo = await verificarRespaldo({
          almacen: crearAlmacenDeRespaldos(almacen),
          clave,
          nombre: argumento,
        });
        escribir(
          salida,
          respaldo.ficha
            ? `Respaldo ${respaldo.nombre} verificado: se descifró completo y sus huellas ` +
                'coinciden con las de su ficha.'
            : `Respaldo ${respaldo.nombre}: se descifró completo, pero no tiene ficha con qué ` +
                'comparar sus huellas.',
        );
        return 0;
      }

      case 'leer': {
        if (!argumento) return usoIncorrecto('Falta el nombre del respaldo.');
        const { clave, almacen } = configuracionDeRespaldo(consola.variables);
        const volcado = leerRespaldo({
          almacen: crearAlmacenDeRespaldos(almacen),
          clave,
          nombre: argumento,
        });
        if (archivoDeSalida) await escribirArchivo(archivoDeSalida, volcado);
        else await pipeline(volcado, salida, { end: false });
        escribir(
          errores,
          `Respaldo ${argumento} descifrado y verificado` +
            (archivoDeSalida ? `: el volcado quedó en ${archivoDeSalida}.` : '.'),
        );
        return 0;
      }

      default:
        return usoIncorrecto(orden ? `Orden desconocida: ${orden}.` : 'Falta la orden.');
    }
  } catch (error) {
    if (error instanceof ErrorDeRespaldo || error instanceof ErrorDeEntorno) {
      escribir(errores, error.message);
    } else {
      escribir(errores, `Error inesperado: ${error instanceof Error ? error.message : error}`);
    }
    return 1;
  }
}

/**
 * Entrega de información al término del contrato (K.23 a K.27): genera la carpeta con la base de datos
 * en SQL y en CSV, los documentos con su índice, los reportes históricos y las bitácoras
 * (docs/operacion/entrega-de-informacion.md).
 *
 *   pnpm exportar-todo --destino <carpeta> [--valores-exactos]
 *
 * En un carril: `pnpm entorno pnpm exportar-todo --destino <carpeta>`. En el servidor: el servicio
 * `entrega` de docker/demo/compose.yml. Termina con código 1 si encontró problemas (un documento que
 * falta o no coincide con su huella, la cadena de la bitácora alterada), que también lista el LEEME.
 */
import path from 'node:path';
import { parseArgs } from 'node:util';

import { formatearEntero } from '@/lib/formato';
import { db } from '@/server/db';
import { generarEntrega } from '@/server/entrega/generar';

function megabytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toLocaleString('es-CL', { maximumFractionDigits: 1 })} MB`;
}

async function principal(argumentos: string[]): Promise<number> {
  try {
    const { values } = parseArgs({
      // pnpm puede pasar el separador `--` antes de los argumentos del script.
      args: argumentos[0] === '--' ? argumentos.slice(1) : argumentos,
      options: {
        destino: { type: 'string' },
        'valores-exactos': { type: 'boolean', default: false },
      },
      strict: true,
      allowPositionals: false,
    });
    if (!values.destino) {
      console.error('Falta --destino <carpeta>: la carpeta donde se crea la de la entrega.');
      return 2;
    }

    console.info('Generando la entrega de información…');
    const resultado = await generarEntrega({
      destino: path.resolve(values.destino),
      valoresExactos: values['valores-exactos'],
    });
    console.info(
      [
        `Carpeta: ${resultado.carpeta}`,
        `Archivos: ${formatearEntero(resultado.archivos)} (${megabytes(resultado.bytes)})`,
        `Base de datos: ${formatearEntero(resultado.tablas)} tablas y ${formatearEntero(resultado.filas)} filas`,
        `Documentos: ${formatearEntero(resultado.documentos)}`,
        `Reportes: ${formatearEntero(resultado.reportes)} archivos y ${formatearEntero(resultado.informes)} informes de disponibilidad`,
        `Bitácora: ${formatearEntero(resultado.eventos)} eventos; registro de accesos: ${formatearEntero(resultado.accesos)}; movimientos de tarjetas: ${formatearEntero(resultado.movimientos)}`,
        `Cadena de la bitácora: ${resultado.cadena.integra ? 'íntegra' : 'ALTERADA'}`,
        `Huella SHA-256 de indice-de-archivos.csv (se informa aparte al entregar): ${resultado.huellaDelIndice}`,
      ].join('\n'),
    );
    if (resultado.problemas.length > 0) {
      console.error(
        [
          `Problemas encontrados (${formatearEntero(resultado.problemas.length)}):`,
          ...resultado.problemas.map((problema) => `- ${problema}`),
        ].join('\n'),
      );
      return 1;
    }
    return 0;
  } finally {
    await db.$disconnect();
  }
}

principal(process.argv.slice(2)).then(
  (codigo) => {
    // Sin process.exit: así la salida estándar termina de escribirse antes de salir.
    process.exitCode = codigo;
  },
  (error: unknown) => {
    console.error(
      'No se pudo generar la entrega:',
      error instanceof Error ? error.message : String(error),
    );
    process.exitCode = 1;
  },
);

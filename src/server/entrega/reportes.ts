import { diaEnChile } from '@/lib/fechas';
import { claveDelMes } from '@/lib/mantenciones';
import { describirParametrosDeReporte, entradaDelReporte } from '@/server/consultas/reportes';
import { db } from '@/server/db';
import { armarExcel } from '@/server/exportaciones/excel';
import { armarPdf } from '@/server/exportaciones/pdf';
import {
  columnasDeExcelDelReporte,
  columnasDePdfDelReporte,
  filaDeTotales,
} from '@/server/exportaciones/reportes';
import { huellaDelContenido } from '@/server/pdf/autenticidad';
import {
  generarPdfDelInforme,
  type ContenidoDelInforme,
} from '@/server/pdf/informe-de-disponibilidad';
import { armarContexto, type ContextoDeUsuario } from '@/server/permisos/contexto';
import { REPORTES } from '@/server/reportes/catalogo';
import { leerParametrosDeReporte } from '@/server/reportes/parametros';
import { MAXIMO_DE_FILAS_EN_PDF } from '@/server/servicios/exportacion-de-reportes';
import { MAXIMO_DE_FILAS_EXPORTADAS } from '@/server/servicios/exportaciones';

import type { Paquete } from './archivos';

/**
 * Los reportes históricos en la entrega de información (K.26): cada reporte del catálogo, un archivo
 * por año en Excel y en PDF, con las mismas columnas, el mismo orden y la fila «Total» que su pantalla
 * (RN-126), y cada informe mensual de disponibilidad (K.15) en PDF. Un reporte nuevo del catálogo
 * entra solo.
 */

/** Quién emite los archivos: la plataforma, no una persona. */
export const EMISOR_DE_LA_ENTREGA = 'Plataforma (entrega de información)';

/**
 * Filas por archivo, las mismas que admite la exportación desde la pantalla (T9.3). Un año con más
 * filas va en partes, y la fila «Total», con los totales del año, va al final de la última.
 */
export const FILAS_POR_EXCEL = MAXIMO_DE_FILAS_EXPORTADAS;
export const FILAS_POR_PDF = MAXIMO_DE_FILAS_EN_PDF;

/**
 * Los permisos con que se calculan los reportes: ver y exportar reportes, con alcance nacional. La
 * entrega la corre quien opera el servidor, no un usuario de la plataforma.
 */
export function usuarioDeLaEntrega(rutaNacional: string): ContextoDeUsuario {
  return armarContexto(
    { id: '00000000-0000-0000-0000-000000000000', nombre: EMISOR_DE_LA_ENTREGA },
    [
      {
        rol: EMISOR_DE_LA_ENTREGA,
        ruta: rutaNacional,
        permisos: ['reportes.ver', 'reportes.exportar'],
      },
    ],
  );
}

export function partir<T>(filas: readonly T[], tamano: number): T[][] {
  const partes: T[][] = [];
  for (let inicio = 0; inicio < filas.length; inicio += tamano) {
    partes.push(filas.slice(inicio, inicio + tamano));
  }
  return partes;
}

/** Los años de la plataforma: desde la primera tarjeta adquirida o el primer evento, hasta hoy. */
export async function aniosDeLaEntrega(ahora: Date): Promise<number[]> {
  const actual = diaEnChile(ahora).anio;
  const tarjetas = await db.tarjeta.aggregate({ _min: { fechaAdquisicion: true } });
  const eventos = await db.eventoAuditoria.aggregate({ _min: { fecha: true } });
  // La fecha de adquisición no tiene hora: llega a medianoche UTC, y su año es el de UTC.
  const primeraAdquisicion = tarjetas._min.fechaAdquisicion?.getUTCFullYear() ?? actual;
  const primerEvento = eventos._min.fecha ? diaEnChile(eventos._min.fecha).anio : actual;
  const primero = Math.min(actual, primeraAdquisicion, primerEvento);
  return Array.from({ length: actual - primero + 1 }, (_, indice) => primero + indice);
}

export type ResumenDeReportes = { archivos: number; informes: number; problemas: string[] };

function sufijoDeParte(indice: number, partes: number): string {
  return partes > 1 ? `-parte-${indice + 1}-de-${partes}` : '';
}

function tituloDeParte(titulo: string, indice: number, partes: number): string {
  return partes > 1 ? `${titulo} (parte ${indice + 1} de ${partes})` : titulo;
}

export async function entregarReportes(
  paquete: Paquete,
  { ahora, demo }: { ahora: Date; demo: boolean },
): Promise<ResumenDeReportes> {
  const problemas: string[] = [];
  let archivos = 0;
  const nacional = await db.unidadOrganizacional.findFirst({
    where: { tipo: 'NACIONAL' },
    select: { ruta: true },
  });
  if (!nacional) {
    problemas.push('No existe la Dirección Nacional: no se calcularon los reportes.');
  } else {
    const usuario = usuarioDeLaEntrega(nacional.ruta);
    const anios = await aniosDeLaEntrega(ahora);
    for (const reporte of REPORTES) {
      for (const anio of anios) {
        const parametros = leerParametrosDeReporte(
          { desde: `${anio}-01-01`, hasta: `${anio}-12-31` },
          reporte,
        );
        const resultado = await reporte.ejecutar(
          await entradaDelReporte(usuario, reporte, parametros, ['reportes.exportar']),
          { clave: parametros.orden, direccion: parametros.direccion },
          null,
        );
        if (resultado.filas.length === 0) continue;
        const encabezado = {
          filtros: await describirParametrosDeReporte(usuario, reporte, parametros),
          emitidoEn: ahora,
          emitidoPor: EMISOR_DE_LA_ENTREGA,
        };
        const total = filaDeTotales(reporte.columnas, resultado.totales);
        const base = `reportes/${reporte.clave}/${reporte.clave}-${anio}`;

        const enExcel = partir(resultado.filas, FILAS_POR_EXCEL);
        for (const [indice, filas] of enExcel.entries()) {
          const archivo = await armarExcel(
            tituloDeParte(reporte.titulo, indice, enExcel.length),
            encabezado,
            columnasDeExcelDelReporte(reporte.columnas),
            filas,
            indice === enExcel.length - 1 ? total : undefined,
          );
          await paquete.escribir(`${base}${sufijoDeParte(indice, enExcel.length)}.xlsx`, archivo);
          archivos += 1;
        }
        const enPdf = partir(resultado.filas, FILAS_POR_PDF);
        for (const [indice, filas] of enPdf.entries()) {
          const archivo = await armarPdf(
            tituloDeParte(reporte.titulo, indice, enPdf.length),
            encabezado,
            columnasDePdfDelReporte(reporte.columnas),
            filas,
            indice === enPdf.length - 1 ? { demo, total } : { demo },
          );
          await paquete.escribir(`${base}${sufijoDeParte(indice, enPdf.length)}.pdf`, archivo);
          archivos += 1;
        }
      }
    }
  }

  // Los informes mensuales de disponibilidad, cada uno con el contenido que se guardó al generarlo.
  const informes = await db.informeDisponibilidad.findMany({
    orderBy: [{ anio: 'asc' }, { mes: 'asc' }],
    select: { anio: true, mes: true, contenido: true, huellaContenido: true },
  });
  let entregados = 0;
  for (const informe of informes) {
    const mes = claveDelMes({ anio: informe.anio, mes: informe.mes });
    if (huellaDelContenido(informe.contenido) !== informe.huellaContenido) {
      problemas.push(
        `El informe de disponibilidad de ${mes} no coincide con su huella: no se entregó.`,
      );
      continue;
    }
    // La huella coincide: el contenido es el que se guardó al generar el informe.
    const pdf = await generarPdfDelInforme(
      informe.contenido as unknown as ContenidoDelInforme,
      informe.huellaContenido,
    );
    await paquete.escribir(`reportes/disponibilidad/informe-de-disponibilidad-${mes}.pdf`, pdf);
    entregados += 1;
  }

  return { archivos, informes: entregados, problemas };
}

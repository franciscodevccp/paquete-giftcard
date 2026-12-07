import writeXlsxFile, { type Cell, type Row } from 'write-excel-file/node';

import { COLUMNAS_DE_LA_CARGA_DE_TARJETAS } from '@/lib/carga-de-tarjetas';
import { formatearEntero } from '@/lib/formato';

/**
 * Plantilla de la carga masiva de tarjetas (C.2, RN-19). La hoja «Tarjetas» trae solo los
 * encabezados, para que ninguna fila de ejemplo se cargue por error. La hoja «Instrucciones» explica
 * cada columna con un ejemplo. El lector toma siempre la primera hoja.
 */

const NEGRITA = { fontWeight: 'bold' } as const;

const texto = (valor: string): Cell => ({ value: valor, type: String });

export async function armarPlantillaDeTarjetas(maxFilas: number): Promise<Uint8Array<ArrayBuffer>> {
  const columnas = COLUMNAS_DE_LA_CARGA_DE_TARJETAS;
  const encabezados: Row = columnas.map((columna) => ({
    value: columna.titulo,
    type: String,
    ...NEGRITA,
  }));
  const instrucciones: Row[] = [
    [{ value: 'Carga masiva de tarjetas', type: String, fontWeight: 'bold', fontSize: 14 }],
    [
      texto(
        `Escriba una tarjeta por fila en la hoja «Tarjetas», hasta ${formatearEntero(maxFilas)} filas, sin cambiar los encabezados. Guarde el archivo como Excel (.xlsx) o CSV UTF-8 y súbalo en la pantalla de carga masiva.`,
      ),
    ],
    [texto('Nunca escriba la clave, el PIN ni el código de canje de una tarjeta.')],
    [null],
    [
      { value: 'Columna', type: String, ...NEGRITA },
      { value: 'Obligatoria', type: String, ...NEGRITA },
      { value: 'Contenido', type: String, ...NEGRITA },
      { value: 'Ejemplo', type: String, ...NEGRITA },
    ],
    ...columnas.map((columna): Row => [
      texto(columna.titulo),
      texto(columna.obligatoria ? 'Sí' : 'No'),
      texto(columna.contenido),
      texto(columna.ejemplo),
    ]),
  ];
  const archivo = await writeXlsxFile([
    {
      sheet: 'Tarjetas',
      data: [encabezados],
      columns: columnas.map((columna) => ({ width: columna.ancho })),
      stickyRowsCount: 1,
    },
    {
      sheet: 'Instrucciones',
      data: instrucciones,
      columns: [{ width: 26 }, { width: 12 }, { width: 90 }, { width: 20 }],
    },
  ]).toBuffer();
  return new Uint8Array(archivo);
}

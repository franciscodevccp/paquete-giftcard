'use client';

import { cantidad, CargaMasiva } from '@/components/comunes/carga-masiva';
import { cargarArchivoDeTarjetas, revisarArchivoDeTarjetas } from '@/server/acciones/tarjetas';
import type { FilaDeTarjetaRevisada } from '@/server/servicios/carga-de-tarjetas';

const tarjetas = (numero: number) => cantidad(numero, 'tarjeta', 'tarjetas');

/** Un valor de la fila, o una raya si la celda venía vacía. */
const valor = (texto: string) => texto || '—';

/**
 * Carga masiva de tarjetas (C.2, L.5): primero se revisa el archivo y se muestra cada fila con sus
 * errores (RN-21); la carga se confirma solo si ninguna fila tiene errores, y entonces se crean todas
 * las tarjetas y su lote (RN-22, RN-24).
 */
export function CargaDeTarjetas() {
  return (
    <CargaMasiva<FilaDeTarjetaRevisada>
      idDelCampo="archivo-de-tarjetas"
      descripcion="Excel (.xlsx) o CSV (.csv) en UTF-8 separado por comas o puntos y comas, de hasta 1 MB. La primera fila lleva los nombres de las columnas, como en la plantilla."
      revisar={revisarArchivoDeTarjetas}
      cargar={async (entrada) => {
        const resultado = await cargarArchivoDeTarjetas(entrada);
        return resultado.ok ? { ok: true, datos: resultado.datos.creadas } : resultado;
      }}
      columnas={[
        {
          titulo: 'Identificador',
          celda: (fila) => <span className="whitespace-nowrap">{valor(fila.identificador)}</span>,
        },
        {
          titulo: 'RUT del proveedor',
          celda: (fila) => <span className="whitespace-nowrap">{valor(fila.rutProveedor)}</span>,
        },
        {
          titulo: 'Origen',
          celda: (fila) => valor([fila.tipoOrigen, fila.numeroOrigen].filter(Boolean).join(' ')),
        },
        {
          titulo: 'Monto',
          celda: (fila) => <span className="whitespace-nowrap">{valor(fila.monto)}</span>,
        },
        { titulo: 'Imputación', celda: (fila) => valor(fila.codigoImputacion) },
        { titulo: 'Cuenta contable', celda: (fila) => valor(fila.codigoCuenta) },
        {
          titulo: 'Fecha de adquisición',
          celda: (fila) => (
            <span className="whitespace-nowrap">{valor(fila.fechaAdquisicion)}</span>
          ),
        },
        {
          titulo: 'Fecha de vencimiento',
          celda: (fila) => (
            <span className="whitespace-nowrap">{valor(fila.fechaVencimiento)}</span>
          ),
        },
        {
          titulo: 'Unidad',
          celda: (fila) =>
            fila.unidad ? `${fila.codigoUnidad} · ${fila.unidad}` : valor(fila.codigoUnidad),
        },
      ]}
      registros={tarjetas}
      textoDeCarga={(creadas) =>
        `${creadas === 1 ? 'Se cargó' : 'Se cargaron'} ${tarjetas(creadas)}. El archivo quedó guardado con su lote.`
      }
    />
  );
}

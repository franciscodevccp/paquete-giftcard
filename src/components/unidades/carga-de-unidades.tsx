'use client';

import { cantidad, CargaMasiva } from '@/components/comunes/carga-masiva';
import { nombreDeRegion } from '@/lib/regiones';
import { NOMBRES_DE_TIPO } from '@/lib/unidades';
import { cargarArchivoDeUnidades, revisarArchivoDeUnidades } from '@/server/acciones/unidades';
import type { FilaRevisada } from '@/server/servicios/carga-de-unidades';

const unidades = (numero: number) => cantidad(numero, 'unidad', 'unidades');

/**
 * Carga masiva de unidades (J.9, L.5): primero se revisa el archivo y se muestra cada fila con sus
 * errores; la carga se confirma solo si ninguna fila tiene errores, y entonces se guardan todas.
 */
export function CargaDeUnidades() {
  return (
    <CargaMasiva<FilaRevisada>
      idDelCampo="archivo-de-unidades"
      descripcion="Excel (.xlsx) o CSV (.csv) en UTF-8, de hasta 1 MB. La primera fila lleva los nombres de las columnas: código, nombre, tipo, código superior y región."
      revisar={revisarArchivoDeUnidades}
      cargar={async (entrada) => {
        const resultado = await cargarArchivoDeUnidades(entrada);
        return resultado.ok ? { ok: true, datos: resultado.datos.creadas } : resultado;
      }}
      columnas={[
        { titulo: 'Código', celda: (fila) => fila.codigo },
        { titulo: 'Nombre', celda: (fila) => fila.nombre },
        {
          titulo: 'Tipo',
          celda: (fila) => (fila.tipoDeUnidad ? NOMBRES_DE_TIPO[fila.tipoDeUnidad] : fila.tipo),
        },
        { titulo: 'Código superior', celda: (fila) => fila.codigoSuperior },
        {
          titulo: 'Región',
          // Solo la dirección regional lleva región; las demás toman la de su superior.
          celda: (fila) =>
            fila.tipoDeUnidad === 'DIRECCION_REGIONAL'
              ? (nombreDeRegion(fila.regionCodigo) ?? fila.region)
              : '—',
        },
      ]}
      registros={unidades}
      textoDeCarga={(creadas) =>
        `${creadas === 1 ? 'Se cargó' : 'Se cargaron'} ${unidades(creadas)}.`
      }
      destino={{ ruta: '/administracion/unidades', texto: 'Ver unidades' }}
    />
  );
}

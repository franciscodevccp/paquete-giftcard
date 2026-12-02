'use client';

import { cantidad, CargaMasiva } from '@/components/comunes/carga-masiva';
import { cargarArchivoDeUsuarios, revisarArchivoDeUsuarios } from '@/server/acciones/usuarios';
import type { FilaDeUsuarioRevisada } from '@/server/servicios/carga-de-usuarios';

const usuarios = (numero: number) => cantidad(numero, 'usuario', 'usuarios');

/**
 * Carga masiva de usuarios (J.9, L.5): primero se revisa el archivo y se muestra cada fila con sus
 * errores; la carga se confirma solo si ninguna fila tiene errores, y entonces se guardan todos.
 */
export function CargaDeUsuarios() {
  return (
    <CargaMasiva<FilaDeUsuarioRevisada>
      idDelCampo="archivo-de-usuarios"
      descripcion="Excel (.xlsx) o CSV (.csv) en UTF-8, de hasta 1 MB. La primera fila lleva los nombres de las columnas: nombre, correo, cargo, código de unidad y rol."
      revisar={revisarArchivoDeUsuarios}
      cargar={async (entrada) => {
        const resultado = await cargarArchivoDeUsuarios(entrada);
        return resultado.ok ? { ok: true, datos: resultado.datos.creados } : resultado;
      }}
      columnas={[
        { titulo: 'Nombre', celda: (fila) => fila.nombre },
        { titulo: 'Correo', celda: (fila) => <span className="break-all">{fila.correo}</span> },
        { titulo: 'Cargo', celda: (fila) => fila.cargo || '—' },
        {
          titulo: 'Unidad principal',
          celda: (fila) =>
            fila.unidad ? `${fila.codigoUnidad} · ${fila.unidad}` : fila.codigoUnidad,
        },
        { titulo: 'Rol', celda: (fila) => fila.rol || '—' },
      ]}
      registros={usuarios}
      textoDeCarga={(creados) =>
        `${creados === 1 ? 'Se cargó' : 'Se cargaron'} ${usuarios(creados)}. Cada uno define su contraseña con «¿Olvidó su contraseña?» en la pantalla de ingreso.`
      }
      destino={{ ruta: '/administracion/usuarios', texto: 'Ver usuarios' }}
    />
  );
}

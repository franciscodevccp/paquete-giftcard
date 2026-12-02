import { entorno } from '@/server/entorno';
import { registro } from '@/server/registro';

import { crearCorreoDeConsola } from './consola';

/**
 * Correo (docs/07-arquitectura-y-stack.md, «Servicios externos»): una interfaz y sus adaptadores.
 * Por ahora solo el de consola (T1.2). El de Resend, con las plantillas HTML, los límites de la DEMO
 * y la bandeja de salida, llega con la tarea T7.3.
 */

export type MensajeDeCorreo = {
  para: string;
  asunto: string;
  texto: string;
};

export type Correo = {
  enviar(mensaje: MensajeDeCorreo): Promise<void>;
};

function crearCorreo(): Correo {
  const { CORREO_PROVEEDOR, ENTORNO } = entorno();
  if (CORREO_PROVEEDOR === 'resend') {
    return {
      enviar: () =>
        Promise.reject(
          new Error('El adaptador de Resend llega con la tarea T7.3: use CORREO_PROVEEDOR=consola'),
        ),
    };
  }
  // Fuera de desarrollo, la consola no muestra el contenido: los correos llevan enlaces que valen
  // como una contraseña, y ningún secreto llega a los registros (docs/08, sección 11).
  return crearCorreoDeConsola({ registro, mostrarContenido: ENTORNO === 'desarrollo' });
}

// Uno por proceso. Las pruebas lo reemplazan por uno en memoria.
const proceso = globalThis as typeof globalThis & { correoDeLaPlataforma?: Correo };

export function correo(): Correo {
  proceso.correoDeLaPlataforma ??= crearCorreo();
  return proceso.correoDeLaPlataforma;
}

/** Solo para las pruebas: reemplaza el adaptador de correo del proceso. */
export function reemplazarCorreo(adaptador: Correo | undefined): void {
  proceso.correoDeLaPlataforma = adaptador;
}

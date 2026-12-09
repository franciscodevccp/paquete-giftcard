import { entorno } from '@/server/entorno';
import { registro } from '@/server/registro';

import { crearCorreoDeConsola } from './consola';
import { crearCorreoDeResend } from './resend';
import type { Correo } from './tipos';

/**
 * Correo (docs/07-arquitectura-y-stack.md, «Servicios externos»): una interfaz y sus adaptadores. Con
 * `CORREO_PROVEEDOR=resend`, el de Resend (T7.3); con `consola`, el que escribe en el registro del
 * servidor (T1.2). Las pruebas usan el de memoria. Los correos salen por la bandeja de salida
 * (src/server/correo/bandeja.ts), que guarda su estado y aplica los límites de la DEMO.
 */

export {
  ErrorDeEnvio,
  type Correo,
  type MensajeDeCorreo,
  type OpcionesDeEnvio,
  type ResultadoDeEnvio,
} from './tipos';

function crearCorreo(): Correo {
  const { CORREO_PROVEEDOR, ENTORNO, RESEND_API_KEY, CORREO_REMITENTE } = entorno();
  if (CORREO_PROVEEDOR === 'resend') {
    // La validación del entorno exige la clave con CORREO_PROVEEDOR=resend.
    return crearCorreoDeResend({ clave: RESEND_API_KEY ?? '', remitente: CORREO_REMITENTE });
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

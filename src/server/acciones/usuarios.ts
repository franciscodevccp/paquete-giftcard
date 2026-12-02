'use server';

import { enviarEnlaceDeRestablecimiento } from '@/server/contrasenas';
import { generarCodigoDeReferencia, type ResultadoDeAccion } from '@/server/errores';
import { registro } from '@/server/registro';
import type { RevisionDeCargaDeUsuarios } from '@/server/servicios/carga-de-usuarios';

import { definirAccion } from './cliente';
import { accionesDeUsuarios as definiciones } from './definiciones/usuarios';

/** Acciones de usuarios (B.1, B.3, B.7, B.8, J.9, L.5). */

const crear = definirAccion(definiciones.crearUsuario);
const editar = definirAccion(definiciones.editarUsuario);
const bloquear = definirAccion(definiciones.bloquearUsuario);
const desbloquear = definirAccion(definiciones.desbloquearUsuario);
const desactivar = definirAccion(definiciones.desactivarUsuario);
const reactivar = definirAccion(definiciones.reactivarUsuario);
const forzarCambio = definirAccion(definiciones.forzarCambioDeClave);
const restablecer = definirAccion(definiciones.restablecerClave);
const cerrarSesiones = definirAccion(definiciones.cerrarSesionesDeUsuario);
const cerrarPropia = definirAccion(definiciones.cerrarSesionPropia);
const revisarCarga = definirAccion(definiciones.revisarCargaDeUsuarios);
const cargar = definirAccion(definiciones.cargarUsuarios);

type Resultado = Promise<ResultadoDeAccion<{ id: string }>>;

export async function crearUsuario(entrada: unknown): Resultado {
  return crear(entrada);
}

export async function editarUsuario(entrada: unknown): Resultado {
  return editar(entrada);
}

export async function bloquearUsuario(entrada: unknown): Resultado {
  return bloquear(entrada);
}

export async function desbloquearUsuario(entrada: unknown): Resultado {
  return desbloquear(entrada);
}

export async function desactivarUsuario(entrada: unknown): Resultado {
  return desactivar(entrada);
}

export async function reactivarUsuario(entrada: unknown): Resultado {
  return reactivar(entrada);
}

export async function forzarCambioDeClave(entrada: unknown): Resultado {
  return forzarCambio(entrada);
}

/**
 * Envía el enlace para restablecer la contraseña (B.7). La acción comprueba permiso, alcance y
 * estado, y deja la bitácora; el correo sale después, con Better Auth.
 */
export async function enviarEnlaceParaRestablecerClave(entrada: unknown): Resultado {
  const resultado = await restablecer(entrada);
  if (!resultado.ok) return resultado;
  try {
    await enviarEnlaceDeRestablecimiento(resultado.datos.correo);
  } catch (error) {
    const codigo = generarCodigoDeReferencia();
    registro.error({ err: error, codigo }, 'No se pudo enviar el enlace para restablecer la clave');
    return {
      ok: false,
      error: {
        tipo: 'ERROR_INTERNO',
        mensaje: 'No se pudo enviar el correo con el enlace. Intente de nuevo en unos minutos.',
        codigo,
      },
    };
  }
  return { ok: true, datos: { id: resultado.datos.id } };
}

export async function cerrarSesionesDeUsuario(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ cerradas: number }>> {
  return cerrarSesiones(entrada);
}

export async function cerrarSesionPropia(entrada: unknown): Resultado {
  return cerrarPropia(entrada);
}

export async function revisarArchivoDeUsuarios(
  entrada: unknown,
): Promise<ResultadoDeAccion<RevisionDeCargaDeUsuarios>> {
  return revisarCarga(entrada);
}

export async function cargarArchivoDeUsuarios(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ creados: number }>> {
  return cargar(entrada);
}

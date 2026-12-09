import { entorno, ErrorDeEntorno } from './entorno';

/**
 * Valida el entorno al iniciar el servidor. Si la configuración no es válida, muestra los problemas
 * (nombres de variables, nunca valores) y termina el proceso. Lanzar el error no basta: Next.js lo
 * registra y deja el servidor corriendo sin poder atender.
 */
export function validarEntornoAlIniciar(): void {
  try {
    entorno();
  } catch (error) {
    if (!(error instanceof ErrorDeEntorno)) throw error;
    console.error(error.message);
    process.exit(1);
  }
}

/**
 * Copia el catálogo de permisos del código a la base al iniciar el servidor, para que cada despliegue
 * traiga sus claves nuevas (docs/04-modelo-de-datos.md, «Permiso»). Va en una transacción, con los
 * eventos de la bitácora de los permisos nuevos que da a los roles. Si la base no responde, lo
 * registra y el servidor sigue: el servicio de roles vuelve a copiarlo cuando le falta una clave.
 */
export async function sincronizarPermisosAlIniciar(): Promise<void> {
  const { registro } = await import('./registro');
  try {
    const { db } = await import('./db');
    const { sincronizarPermisos } = await import('./servicios/roles');
    const resultado = await db.$transaction((tx) => sincronizarPermisos(tx));
    if (resultado.creados > 0 || resultado.actualizados > 0) {
      registro.info(resultado, 'Catálogo de permisos copiado a la base');
    }
  } catch (error) {
    registro.error({ err: error }, 'No se pudo copiar el catálogo de permisos a la base');
  }
}

/**
 * Copia a la base los catálogos, estados, transiciones y parámetros del código al iniciar el
 * servidor, sin pisar lo que cambió el administrador (docs/04-modelo-de-datos.md, sección 10). Va en
 * una transacción, con los eventos de la bitácora de lo que repone. Si la base no responde, lo
 * registra y el servidor sigue: mientras falte un parámetro, rige su valor inicial.
 */
export async function sincronizarConfiguracionAlIniciar(): Promise<void> {
  const { registro } = await import('./registro');
  try {
    const { db } = await import('./db');
    const { sincronizarConfiguracion } = await import('./configuracion/sincronizar');
    const resultado = await db.$transaction((tx) => sincronizarConfiguracion(tx));
    if (resultado.creados > 0 || resultado.actualizados > 0) {
      registro.info(resultado, 'Catálogos, estados y parámetros copiados a la base');
    }
  } catch (error) {
    registro.error({ err: error }, 'No se pudieron copiar los catálogos, estados y parámetros');
  }
}

/**
 * Genera los documentos que falten (O.4, D.5; docs/05-reglas-de-negocio.md, sección 7): los de los
 * registros anteriores a T3.4 y los que fallaron al confirmar su operación. Corre al iniciar el
 * servidor, sin detenerlo. Cada documento se genera una sola vez, aunque corra en dos procesos.
 */
export async function emitirDocumentosPendientesAlIniciar(): Promise<void> {
  const { registro } = await import('./registro');
  try {
    const { emitirDocumentosPendientes } = await import('./servicios/documentos-generados');
    const resultado = await emitirDocumentosPendientes();
    if (resultado.emitidos > 0 || resultado.fallidos > 0) {
      registro.info(resultado, 'Documentos pendientes generados');
    }
  } catch (error) {
    registro.error({ err: error }, 'No se pudieron generar los documentos pendientes');
  }
}

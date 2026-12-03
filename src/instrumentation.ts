/**
 * Next.js ejecuta `register` una vez al iniciar el servidor, antes de atender peticiones.
 * Aquí se validan las variables de entorno: si falta una obligatoria, la aplicación no inicia
 * (docs/07-arquitectura-y-stack.md, «Variables de entorno»). Después se copian a la base el catálogo
 * de permisos y los catálogos, estados, transiciones y parámetros del código (docs/04-modelo-de-datos.md,
 * «Permiso» y sección 10).
 */
export async function register() {
  // El código que usa APIs de Node.js va en un módulo aparte, que no entra en la compilación Edge.
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const {
      sincronizarConfiguracionAlIniciar,
      sincronizarPermisosAlIniciar,
      validarEntornoAlIniciar,
    } = await import('@/server/arranque');
    validarEntornoAlIniciar();
    // Durante `next build` no hay base de datos que actualizar.
    if (process.env.NEXT_PHASE !== 'phase-production-build') {
      await sincronizarPermisosAlIniciar();
      await sincronizarConfiguracionAlIniciar();
    }
  }
}

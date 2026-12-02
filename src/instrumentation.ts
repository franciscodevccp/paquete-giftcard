/**
 * Next.js ejecuta `register` una vez al iniciar el servidor, antes de atender peticiones.
 * Aquí se validan las variables de entorno: si falta una obligatoria, la aplicación no inicia
 * (docs/07-arquitectura-y-stack.md, «Variables de entorno»). Después se copia el catálogo de
 * permisos a la base (docs/04-modelo-de-datos.md, «Permiso»).
 */
export async function register() {
  // El código que usa APIs de Node.js va en un módulo aparte, que no entra en la compilación Edge.
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { sincronizarPermisosAlIniciar, validarEntornoAlIniciar } =
      await import('@/server/arranque');
    validarEntornoAlIniciar();
    // Durante `next build` no hay base de datos que actualizar.
    if (process.env.NEXT_PHASE !== 'phase-production-build') await sincronizarPermisosAlIniciar();
  }
}

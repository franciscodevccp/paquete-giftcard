/**
 * Next.js ejecuta `register` una vez al iniciar el servidor, antes de atender peticiones.
 * Aquí se validan las variables de entorno: si falta una obligatoria, la aplicación no inicia
 * (docs/07-arquitectura-y-stack.md, «Variables de entorno»).
 */
export async function register() {
  // El código que usa APIs de Node.js va en un módulo aparte, que no entra en la compilación Edge.
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { validarEntornoAlIniciar } = await import('@/server/arranque');
    validarEntornoAlIniciar();
  }
}

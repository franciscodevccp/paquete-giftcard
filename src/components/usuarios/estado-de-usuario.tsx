import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { NOMBRES_DE_ESTADO_DE_USUARIO, type EstadoDeUsuario } from '@/lib/usuarios';

/**
 * Estado de un usuario (B.1, B.8): «Activo», «Bloqueado» o «Desactivado». Un usuario activo con el
 * bloqueo automático por intentos fallidos vigente también se muestra «Bloqueado».
 */
export function EstadoDeUsuarioEtiqueta({
  estado,
  bloqueado,
}: {
  estado: EstadoDeUsuario;
  bloqueado: boolean;
}) {
  if (estado === 'INACTIVO') {
    return <EtiquetaEstado etiqueta={NOMBRES_DE_ESTADO_DE_USUARIO.INACTIVO} tono="neutro" />;
  }
  if (bloqueado) {
    return <EtiquetaEstado etiqueta={NOMBRES_DE_ESTADO_DE_USUARIO.BLOQUEADO} tono="peligro" />;
  }
  return <EtiquetaEstado etiqueta={NOMBRES_DE_ESTADO_DE_USUARIO.ACTIVO} tono="exito" />;
}

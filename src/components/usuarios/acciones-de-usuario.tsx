'use client';

import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { DialogoConfirmacion } from '@/components/comunes/dialogo-confirmacion';
import { Button } from '@/components/ui/button';
import {
  bloquearUsuario,
  cerrarSesionesDeUsuario,
  desactivarUsuario,
  desbloquearUsuario,
  enviarEnlaceParaRestablecerClave,
  forzarCambioDeClave,
  reactivarUsuario,
} from '@/server/acciones/usuarios';
import type { ErrorDeRespuesta } from '@/server/errores';

/** Acciones de la ficha de un usuario. La página decide cuáles se muestran; el servidor las vuelve a comprobar. */
export type AccionDeUsuario =
  | 'bloquear'
  | 'desbloquear'
  | 'desactivar'
  | 'reactivar'
  | 'forzarCambioDeClave'
  | 'enviarEnlace'
  | 'cerrarSesiones';

type Usuario = { id: string; version: number; nombre: string; correo: string };

/** El rechazo, como lo muestra el diálogo: con su código de referencia si fue inesperado. */
function mensajeDe(error: ErrorDeRespuesta): string {
  return error.tipo === 'ERROR_INTERNO'
    ? `${error.mensaje} Código: ${error.codigo}.`
    : error.mensaje;
}

/**
 * Botones de la ficha de un usuario (B.1, B.3, B.7, B.8), cada uno con su confirmación. Bloquear y
 * desactivar piden motivo y cierran en el acto las sesiones del usuario.
 */
export function AccionesDeUsuario({
  usuario,
  acciones,
  sesionesAbiertas,
}: {
  usuario: Usuario;
  acciones: readonly AccionDeUsuario[];
  sesionesAbiertas: number;
}) {
  const router = useRouter();
  const { id, version, nombre, correo } = usuario;

  /** Ejecuta la acción; si falla, el diálogo queda abierto con el mensaje. */
  async function ejecutar(
    accion: Promise<{ ok: true } | { ok: false; error: ErrorDeRespuesta }>,
    exito: string,
  ): Promise<string | undefined> {
    const resultado = await accion;
    if (!resultado.ok) return mensajeDe(resultado.error);
    toast.success(exito);
    router.refresh();
  }

  return (
    <div className="flex flex-wrap gap-2">
      {acciones.includes('bloquear') && (
        <DialogoConfirmacion
          titulo="Bloquear usuario"
          descripcion={`${nombre} no podrá ingresar y sus sesiones abiertas se cerrarán en este momento. Podrá desbloquearlo después.`}
          textoConfirmar="Bloquear"
          conMotivo
          destructiva
          alConfirmar={(motivo) =>
            ejecutar(
              bloquearUsuario({ id, version, motivo }),
              'Se bloqueó al usuario y se cerraron sus sesiones.',
            )
          }
        >
          <Button type="button" variant="outline" size="sm">
            Bloquear
          </Button>
        </DialogoConfirmacion>
      )}
      {acciones.includes('desbloquear') && (
        <DialogoConfirmacion
          titulo="Desbloquear usuario"
          descripcion={`${nombre} podrá volver a ingresar.`}
          textoConfirmar="Desbloquear"
          alConfirmar={() =>
            ejecutar(desbloquearUsuario({ id, version }), 'Se desbloqueó al usuario.')
          }
        >
          <Button type="button" variant="outline" size="sm">
            Desbloquear
          </Button>
        </DialogoConfirmacion>
      )}
      {acciones.includes('desactivar') && (
        <DialogoConfirmacion
          titulo="Desactivar usuario"
          descripcion={`${nombre} no podrá ingresar y sus sesiones abiertas se cerrarán en este momento. Su historia y sus roles se conservan, y se puede reactivar.`}
          textoConfirmar="Desactivar"
          conMotivo
          destructiva
          alConfirmar={(motivo) =>
            ejecutar(
              desactivarUsuario({ id, version, motivo }),
              'Se desactivó al usuario y se cerraron sus sesiones.',
            )
          }
        >
          <Button type="button" variant="outline" size="sm">
            Desactivar
          </Button>
        </DialogoConfirmacion>
      )}
      {acciones.includes('reactivar') && (
        <DialogoConfirmacion
          titulo="Reactivar usuario"
          descripcion={`${nombre} podrá volver a ingresar con su contraseña.`}
          textoConfirmar="Reactivar"
          alConfirmar={() => ejecutar(reactivarUsuario({ id, version }), 'Se reactivó al usuario.')}
        >
          <Button type="button" variant="outline" size="sm">
            Reactivar
          </Button>
        </DialogoConfirmacion>
      )}
      {acciones.includes('forzarCambioDeClave') && (
        <DialogoConfirmacion
          titulo="Forzar cambio de contraseña"
          descripcion={`${nombre} deberá cambiar su contraseña en su próximo ingreso, o al seguir usando la sesión que tenga abierta.`}
          textoConfirmar="Forzar cambio"
          alConfirmar={() =>
            ejecutar(
              forzarCambioDeClave({ id }),
              'El usuario deberá cambiar su contraseña en su próximo ingreso.',
            )
          }
        >
          <Button type="button" variant="outline" size="sm">
            Forzar cambio de contraseña
          </Button>
        </DialogoConfirmacion>
      )}
      {acciones.includes('enviarEnlace') && (
        <DialogoConfirmacion
          titulo="Restablecer contraseña"
          descripcion={`Se enviará a ${correo} un enlace de un solo uso para definir una contraseña nueva. La contraseña actual sigue valiendo hasta que la cambie.`}
          textoConfirmar="Enviar enlace"
          alConfirmar={() =>
            ejecutar(enviarEnlaceParaRestablecerClave({ id }), `Se envió el enlace a ${correo}.`)
          }
        >
          <Button type="button" variant="outline" size="sm">
            Restablecer contraseña
          </Button>
        </DialogoConfirmacion>
      )}
      {acciones.includes('cerrarSesiones') && sesionesAbiertas > 0 && (
        <DialogoConfirmacion
          titulo="Cerrar sesiones"
          descripcion={`Se cerrarán en este momento ${sesionesAbiertas === 1 ? 'la sesión abierta' : `las ${sesionesAbiertas} sesiones abiertas`} de ${nombre}. Podrá volver a ingresar.`}
          textoConfirmar="Cerrar sesiones"
          destructiva
          alConfirmar={() =>
            ejecutar(cerrarSesionesDeUsuario({ id }), 'Se cerraron las sesiones del usuario.')
          }
        >
          <Button type="button" variant="outline" size="sm">
            Cerrar sesiones
          </Button>
        </DialogoConfirmacion>
      )}
    </div>
  );
}

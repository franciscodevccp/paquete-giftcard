import type { EstadoCorreo } from '@/generated/prisma/client';
import { ESTADOS_DE_CORREO, type AlertaDePrueba } from '@/lib/alertas';
import type { ContextoDeServicio } from '@/server/acciones/cliente';
import { datosDeLaPlataforma } from '@/server/alertas/correos';
import { encolarCorreos } from '@/server/correo/bandeja';
import { correoDeAlertaDePrueba } from '@/server/correo/plantillas';
import { exigirPermisoNacional } from '@/server/permisos/verificar';

/**
 * Correos de la plataforma (O.14, T7.3; docs/05-reglas-de-negocio.md, sección 6). La bandeja de
 * salida vale para toda la institución: se ve y se usa con `admin.correos` de alcance nacional.
 */

const PERMISO_DE_LA_BANDEJA = 'admin.correos';

/**
 * Deja en la bandeja de salida una alerta de prueba para el correo indicado, que se envía apenas se
 * confirma la operación. Sirve para comprobar que los correos de alerta llegan a una casilla. En la
 * DEMO rigen sus límites: a un dominio no permitido, o sobre el tope diario, el correo queda
 * «Bloqueado en la DEMO» y la respuesta dice por qué.
 */
export async function enviarAlertaDePrueba(
  entrada: AlertaDePrueba,
  ctx: ContextoDeServicio,
): Promise<{ id: string; estado: EstadoCorreo; motivo: string | null }> {
  exigirPermisoNacional(ctx.usuario, PERMISO_DE_LA_BANDEJA);
  const [correo] = await encolarCorreos(ctx.tx, [
    {
      mensaje: correoDeAlertaDePrueba({
        ...datosDeLaPlataforma(),
        para: entrada.para,
        solicitadoPor: ctx.usuario.nombre,
      }),
      plantilla: 'ALERTA_DE_PRUEBA',
    },
  ]);
  if (!correo) throw new Error('La bandeja de salida no devolvió el correo encolado.');

  ctx.anotarEvento({
    descripcion: `Envió una alerta de prueba a ${entrada.para}`,
    entidadTipo: 'CorreoEnviado',
    entidadId: correo.id,
    entidadFolio: entrada.para,
    datosDespues: {
      destinatario: entrada.para,
      estado: ESTADOS_DE_CORREO[correo.estado].etiqueta,
      ...(correo.error ? { motivo: correo.error } : {}),
    },
  });
  return { id: correo.id, estado: correo.estado, motivo: correo.error };
}

import { esquemaDeAlertaDePrueba } from '@/lib/alertas';
import { enviarCorreoDeLaBandeja } from '@/server/correo/bandeja';
import { enviarAlertaDePrueba } from '@/server/servicios/correos';

import type { DefinicionDeAccion } from '../cliente';

/**
 * Acciones de los correos (T7.3, O.14). Enviar una alerta de prueba exige `admin.correos`, y su
 * servicio exige además el alcance nacional. Tiene un límite de uso por persona, y el correo se envía
 * apenas se confirma la operación. Las define este módulo y las publica src/server/acciones/correos.ts:
 * así las pruebas las ejecutan con un usuario de prueba.
 */

function definicion<E, S>(def: DefinicionDeAccion<E, S>): DefinicionDeAccion<E, S> {
  return def;
}

export const accionesDeCorreos = {
  enviarAlertaDePrueba: definicion({
    modulo: 'correos',
    accion: 'ENVIAR_ALERTA_DE_PRUEBA',
    descripcion: 'Envió una alerta de prueba',
    permiso: 'admin.correos',
    limite: 'alertaDePrueba',
    esquema: esquemaDeAlertaDePrueba,
    servicio: enviarAlertaDePrueba,
    async despues({ id, estado }) {
      if (estado === 'EN_COLA') await enviarCorreoDeLaBandeja(id);
    },
  }),
};

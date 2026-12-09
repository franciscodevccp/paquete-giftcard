import {
  esquemaDeNotificacion,
  esquemaDePreferencias,
  esquemaDeReglaDeAlerta,
  esquemaSinDatos,
} from '@/lib/alertas';
import {
  editarReglaDeAlerta,
  guardarPreferenciasDeNotificacion,
  marcarNotificacionLeida,
  marcarTodasLasNotificacionesLeidas,
} from '@/server/servicios/alertas';

import type { DefinicionDeAccion } from '../cliente';

/**
 * Acciones de las alertas y las notificaciones (T7.2: RN-94, RN-95). Editar una regla exige
 * `alertas.configurar`, y su servicio exige además el alcance nacional. Marcar notificaciones como
 * leídas y guardar las preferencias de notificación (T7.3) exigen `alertas.ver`, y sus servicios
 * cambian solo las del usuario. Las define este módulo y
 * las publica src/server/acciones/alertas.ts: así las pruebas las ejecutan con un usuario de prueba.
 */

function definicion<E, S>(def: DefinicionDeAccion<E, S>): DefinicionDeAccion<E, S> {
  return def;
}

export const accionesDeAlertas = {
  editarReglaDeAlerta: definicion({
    modulo: 'alertas',
    accion: 'EDITAR',
    descripcion: 'Editó una regla de alerta',
    permiso: 'alertas.configurar',
    esquema: esquemaDeReglaDeAlerta,
    servicio: editarReglaDeAlerta,
  }),
  marcarNotificacionLeida: definicion({
    modulo: 'alertas',
    accion: 'MARCAR_LEIDA',
    descripcion: 'Marcó una notificación como leída',
    permiso: 'alertas.ver',
    esquema: esquemaDeNotificacion,
    servicio: marcarNotificacionLeida,
  }),
  marcarTodasLasNotificacionesLeidas: definicion({
    modulo: 'alertas',
    accion: 'MARCAR_TODAS_LEIDAS',
    descripcion: 'Marcó todas sus notificaciones como leídas',
    permiso: 'alertas.ver',
    esquema: esquemaSinDatos,
    servicio: marcarTodasLasNotificacionesLeidas,
  }),
  guardarPreferenciasDeNotificacion: definicion({
    modulo: 'alertas',
    accion: 'GUARDAR_PREFERENCIAS',
    descripcion: 'Guardó sus preferencias de notificación',
    permiso: 'alertas.ver',
    esquema: esquemaDePreferencias,
    servicio: guardarPreferenciasDeNotificacion,
  }),
};

import {
  esquemaDeAnulacionDeRendicion,
  esquemaDeEdicionDeGasto,
  esquemaDeEnvioDeRendicion,
  esquemaDeGastoNuevo,
  esquemaDeGastoQuitado,
  esquemaDeRendicionNueva,
} from '@/lib/rendiciones';
import { emitirDocumentosDe } from '@/server/servicios/documentos-generados';
import {
  agregarGasto,
  anularRendicion,
  crearRendicion,
  editarGasto,
  enviarRendicion,
  quitarGasto,
} from '@/server/servicios/rendiciones';

import type { DefinicionDeAccion } from '../cliente';

/**
 * Acciones de la rendición de gastos (E.1 a E.3; RN-32, RN-35, RN-36, RN-40 y RN-47). Crear la
 * rendición y registrar, editar y quitar sus gastos exigen `rendiciones.crear`; anular un borrador,
 * `rendiciones.anular`, y enviarlo a revisión (E.8, RN-43 a RN-48), `rendiciones.enviar`. Sus
 * servicios comprueban el alcance sobre la unidad de la tarjeta o de la rendición. Las define este módulo y las publica src/server/acciones/rendiciones.ts: así las pruebas
 * las ejecutan con un usuario de prueba.
 */

function definicion<E, S>(def: DefinicionDeAccion<E, S>): DefinicionDeAccion<E, S> {
  return def;
}

export const accionesDeRendiciones = {
  crearRendicion: definicion({
    modulo: 'rendiciones',
    accion: 'CREAR',
    descripcion: 'Creó una rendición',
    permiso: 'rendiciones.crear',
    esquema: esquemaDeRendicionNueva,
    servicio: (entrada, ctx) => crearRendicion(entrada, ctx),
  }),
  agregarGasto: definicion({
    modulo: 'rendiciones',
    accion: 'AGREGAR_GASTO',
    descripcion: 'Agregó un gasto',
    permiso: 'rendiciones.crear',
    esquema: esquemaDeGastoNuevo,
    servicio: (entrada, ctx) => agregarGasto(entrada, ctx),
  }),
  editarGasto: definicion({
    modulo: 'rendiciones',
    accion: 'EDITAR_GASTO',
    descripcion: 'Editó un gasto',
    permiso: 'rendiciones.crear',
    esquema: esquemaDeEdicionDeGasto,
    servicio: (entrada, ctx) => editarGasto(entrada, ctx),
  }),
  quitarGasto: definicion({
    modulo: 'rendiciones',
    accion: 'QUITAR_GASTO',
    descripcion: 'Quitó un gasto',
    permiso: 'rendiciones.crear',
    esquema: esquemaDeGastoQuitado,
    servicio: (entrada, ctx) => quitarGasto(entrada, ctx),
  }),
  anularRendicion: definicion({
    modulo: 'rendiciones',
    accion: 'ANULAR',
    descripcion: 'Anuló una rendición',
    permiso: 'rendiciones.anular',
    esquema: esquemaDeAnulacionDeRendicion,
    servicio: (entrada, ctx) => anularRendicion(entrada, ctx),
  }),
  enviarRendicion: definicion({
    modulo: 'rendiciones',
    accion: 'ENVIAR',
    descripcion: 'Envió una rendición a revisión',
    permiso: 'rendiciones.enviar',
    esquema: esquemaDeEnvioDeRendicion,
    servicio: (entrada, ctx) => enviarRendicion(entrada, ctx),
    // RN-48: el comprobante de rendición enviada se genera después de confirmar el envío.
    despues: ({ id, folio }) => emitirDocumentosDe({ rendicionId: id, folio }),
  }),
};

import { z } from 'zod';

import { esquemaDeAnulacionDeLote } from '@/lib/carga-de-tarjetas';
import { esquemaDeOrigenNuevo, esquemaDeProveedorNuevo } from '@/lib/catalogos-de-adquisicion';
import {
  esquemaDeAnulacion,
  esquemaDeBloqueo,
  esquemaDeCambioDeSubestado,
  esquemaDeDesbloqueo,
} from '@/lib/estados-de-tarjeta';
import {
  esquemaDeAjusteDeMonto,
  esquemaDeEdicionDeTarjeta,
  esquemaDeTarjetaNueva,
} from '@/lib/tarjetas';
import { LISTADO_DE_TARJETAS } from '@/server/consultas/listado-de-tarjetas';
import {
  crearOrigenAlRegistrarTarjeta,
  crearProveedorAlRegistrarTarjeta,
} from '@/server/servicios/catalogos-de-adquisicion';
import {
  anularTarjeta,
  bloquearTarjeta,
  cambiarSubestadoDeTarjeta,
  desbloquearTarjeta,
} from '@/server/servicios/estados-de-tarjeta';
import { exportarTarjetas } from '@/server/servicios/exportaciones';
import {
  contenidoDe,
  esquemaDeArchivoDeCarga,
  PLAZO_DE_LA_CARGA_MASIVA,
} from '@/server/servicios/archivos-de-carga';
import {
  anularLoteDeCarga,
  cargarTarjetas,
  leerArchivoDeTarjetas,
  revisarCargaDeTarjetas,
} from '@/server/servicios/carga-de-tarjetas';
import {
  ajustarMontoDeTarjeta,
  editarTarjeta,
  registrarTarjeta,
} from '@/server/servicios/tarjetas';

import type { DefinicionDeAccion } from '../cliente';

import { filtrosDeListado } from './filtros-de-listado';

/**
 * Acciones de las tarjetas. El registro (C.1, C.3 a C.7) exige `tarjetas.crear`; «Editar» (C.5),
 * `tarjetas.editar`, y «Ajustar monto» (C.5, RN-16), `tarjetas.ajustar_monto`, y sus servicios los
 * comprueban sobre la unidad que custodia la tarjeta. Bloquear,
 * desbloquear, anular y cambiar el subestado (C.8, L.4) exigen `tarjetas.cambiar_estado`, y el
 * servicio lo comprueba sobre la unidad que custodia la tarjeta. La carga masiva (C.2, L.5) exige
 * `tarjetas.cargar_masivo`, y el servicio lo comprueba sobre la unidad de cada fila y del lote. Las
 * define este módulo y las publica src/server/acciones/tarjetas.ts (la plantilla, la ruta de
 * src/app/api/plantillas/): así las pruebas las ejecutan con un usuario de prueba.
 */

function definicion<E, S>(def: DefinicionDeAccion<E, S>): DefinicionDeAccion<E, S> {
  return def;
}

export const accionesDeTarjetas = {
  registrarTarjeta: definicion({
    modulo: 'tarjetas',
    accion: 'REGISTRAR',
    descripcion: 'Registró una tarjeta',
    permiso: 'tarjetas.crear',
    esquema: esquemaDeTarjetaNueva,
    servicio: (entrada, ctx) => registrarTarjeta(entrada, ctx),
  }),
  editarTarjeta: definicion({
    modulo: 'tarjetas',
    accion: 'EDITAR',
    descripcion: 'Editó una tarjeta',
    permiso: 'tarjetas.editar',
    esquema: esquemaDeEdicionDeTarjeta,
    servicio: (entrada, ctx) => editarTarjeta(entrada, ctx),
  }),
  ajustarMontoDeTarjeta: definicion({
    modulo: 'tarjetas',
    accion: 'AJUSTAR_MONTO',
    descripcion: 'Ajustó el monto de una tarjeta',
    permiso: 'tarjetas.ajustar_monto',
    esquema: esquemaDeAjusteDeMonto,
    servicio: (entrada, ctx) => ajustarMontoDeTarjeta(entrada, ctx),
  }),
  crearProveedor: definicion({
    modulo: 'catalogos',
    accion: 'CREAR',
    descripcion: 'Creó un proveedor al registrar una tarjeta',
    permiso: 'tarjetas.crear',
    esquema: esquemaDeProveedorNuevo,
    servicio: crearProveedorAlRegistrarTarjeta,
  }),
  crearOrigen: definicion({
    modulo: 'catalogos',
    accion: 'CREAR',
    descripcion: 'Creó un origen de adquisición al registrar una tarjeta',
    permiso: 'tarjetas.crear',
    esquema: esquemaDeOrigenNuevo,
    servicio: crearOrigenAlRegistrarTarjeta,
  }),
  bloquearTarjeta: definicion({
    modulo: 'tarjetas',
    accion: 'BLOQUEAR',
    descripcion: 'Bloqueó una tarjeta',
    permiso: 'tarjetas.cambiar_estado',
    esquema: esquemaDeBloqueo,
    servicio: (entrada, ctx) => bloquearTarjeta(entrada, ctx),
  }),
  desbloquearTarjeta: definicion({
    modulo: 'tarjetas',
    accion: 'DESBLOQUEAR',
    descripcion: 'Desbloqueó una tarjeta',
    permiso: 'tarjetas.cambiar_estado',
    esquema: esquemaDeDesbloqueo,
    servicio: (entrada, ctx) => desbloquearTarjeta(entrada, ctx),
  }),
  anularTarjeta: definicion({
    modulo: 'tarjetas',
    accion: 'ANULAR',
    descripcion: 'Anuló una tarjeta',
    permiso: 'tarjetas.cambiar_estado',
    esquema: esquemaDeAnulacion,
    servicio: (entrada, ctx) => anularTarjeta(entrada, ctx),
  }),
  cambiarSubestado: definicion({
    modulo: 'tarjetas',
    accion: 'CAMBIAR_SUBESTADO',
    descripcion: 'Cambió el subestado de una tarjeta',
    permiso: 'tarjetas.cambiar_estado',
    esquema: esquemaDeCambioDeSubestado,
    servicio: (entrada, ctx) => cambiarSubestadoDeTarjeta(entrada, ctx),
  }),
  revisarCargaDeTarjetas: definicion({
    modulo: 'tarjetas',
    accion: 'REVISAR_CARGA',
    descripcion: 'Revisó un archivo de carga masiva de tarjetas',
    permiso: 'tarjetas.cargar_masivo',
    esquema: esquemaDeArchivoDeCarga,
    servicio: async ({ archivo }, ctx) =>
      revisarCargaDeTarjetas(await leerArchivoDeTarjetas(await contenidoDe(archivo), ctx.tx), ctx),
  }),
  cargarTarjetas: definicion({
    modulo: 'tarjetas',
    accion: 'CARGA_MASIVA',
    descripcion: 'Cargó tarjetas desde un archivo',
    permiso: 'tarjetas.cargar_masivo',
    esquema: esquemaDeArchivoDeCarga,
    servicio: async ({ archivo }, ctx) => {
      const contenido = await contenidoDe(archivo);
      return cargarTarjetas(contenido, await leerArchivoDeTarjetas(contenido, ctx.tx), ctx);
    },
    // Guarda el archivo original: cuenta como una subida (docs/08-seguridad.md, sección 9).
    limite: 'subida',
    tiempoMaximo: PLAZO_DE_LA_CARGA_MASIVA,
  }),
  anularLoteDeCarga: definicion({
    modulo: 'tarjetas',
    accion: 'ANULAR_LOTE',
    descripcion: 'Anuló un lote de carga de tarjetas',
    permiso: 'tarjetas.cargar_masivo',
    esquema: esquemaDeAnulacionDeLote,
    servicio: (entrada, ctx) => anularLoteDeCarga(entrada, ctx),
    tiempoMaximo: PLAZO_DE_LA_CARGA_MASIVA,
  }),
  /**
   * «Exportar a Excel» del listado (C.8): exige `reportes.exportar`, y el servicio exige además
   * `tarjetas.ver` y trae solo las tarjetas de su alcance. Tiene el límite de uso de las
   * exportaciones (docs/08-seguridad.md, sección 9).
   */
  exportarTarjetas: definicion({
    modulo: 'tarjetas',
    accion: 'EXPORTAR',
    descripcion: 'Exportó el listado de tarjetas',
    permiso: 'reportes.exportar',
    esquema: filtrosDeListado(LISTADO_DE_TARJETAS),
    servicio: exportarTarjetas,
    limite: 'exportacion',
  }),
  descargarPlantillaDeTarjetas: definicion({
    modulo: 'tarjetas',
    accion: 'DESCARGAR_PLANTILLA',
    descripcion: 'Descargó la plantilla de carga masiva de tarjetas',
    permiso: 'tarjetas.cargar_masivo',
    esquema: z.object({}),
    servicio: () => Promise.resolve({ emitidaEn: new Date() }),
  }),
};

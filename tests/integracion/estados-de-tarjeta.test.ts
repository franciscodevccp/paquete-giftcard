import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
  type DependenciasDelCliente,
} from '@/server/acciones/cliente';
import { accionesDeCatalogosDeAdquisicion } from '@/server/acciones/definiciones/catalogos-de-adquisicion';
import { accionesDeTarjetas } from '@/server/acciones/definiciones/tarjetas';
import { accionesDeUnidades } from '@/server/acciones/definiciones/unidades';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { sincronizarConfiguracion } from '@/server/configuracion/sincronizar';
import { historialDeTarjeta, LISTADO_DEL_HISTORIAL } from '@/server/consultas/auditoria';
import {
  LISTADO_DE_MOVIMIENTOS,
  listarMovimientosDeTarjeta,
  obtenerFichaDeTarjeta,
} from '@/server/consultas/tarjetas';
import { db } from '@/server/db';
import type { ResultadoDeAccion } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';
import { vencerTarjetas } from '@/server/servicios/estados-de-tarjeta';
import { crearEstructuraBase } from '@/server/servicios/unidades';
import { ejecutarTarea } from '@/server/trabajos/ejecutar';
import { TAREAS } from '@/server/trabajos/tareas';
import { vencimientoDeTarjetas } from '@/server/trabajos/vencimiento';

import { clienteDueno, desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Estados e historial de movimientos de la tarjeta (T2.2: C.8, C.9, L.4): bloquear, desbloquear,
 * anular y cambiar el subestado con el cliente de acciones y la bitácora reales, el vencimiento
 * diario y la ficha que los ofrece. El reloj queda fijo el 07-12-2026 a mediodía en Chile, y avanza
 * un minuto entre un cambio y el siguiente.
 */

const T0 = new Date('2026-12-07T15:00:00.000Z');
const TODO_EL_PAIS = ['/nac/'];
const BIOBIO = ['/nac/r08/'];
const SIN_PERMISO = { tipo: 'SIN_PERMISO', mensaje: 'No tiene permiso para esta acción.' };
const NO_ENCONTRADO = { tipo: 'NO_ENCONTRADO', mensaje: 'No encontramos lo que busca.' };
const CONFLICTO = {
  tipo: 'CONFLICTO',
  mensaje:
    'Otra persona modificó este registro mientras usted trabajaba. Recargue la página e intente de nuevo.',
};
// Desde T2.4 la ficha ofrece también «Editar» y «Ajustar monto» (C.5), y desde T3.2 «Asignar» (D.1).
// Las personas de estas pruebas no tienen sus permisos, así que nunca se ofrecen aquí: las prueban
// listado-y-ficha-de-tarjetas y asignaciones.
const NINGUNA_ACCION = {
  bloquear: null,
  desbloquear: null,
  anular: null,
  cambiarSubestado: null,
  editar: false,
  ajustarMonto: null,
  asignar: null,
};
const RECUPERADA = 'Se recuperó la tarjeta en la oficina regional.';

type Persona = { id: string; nombre: string };
type Catalogos = { proveedorId: string; origenId: string; imputacionId: string; cuentaId: string };
type Tarjeta = { id: string; identificador: string };

let administracion: Persona;
let gestion: Persona;
let encargado: Persona;
let catalogos: Catalogos | undefined;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  await limpiarBase();
  await db.$transaction(async (tx) => {
    await crearEstructuraBase(tx);
    await sincronizarConfiguracion(tx);
  });
  administracion = await persona('Administración de prueba', 'administracion@ejemplo.cl');
  gestion = await persona('Gestión nacional de prueba', 'gestion@ejemplo.cl');
  encargado = await persona('Encargado del Biobío', 'encargado@ejemplo.cl');
  catalogos = undefined;
});

afterEach(() => {
  vi.useRealTimers();
});

afterAll(async () => {
  await desconectarDueno();
  await db.$disconnect();
});

async function persona(nombre: string, correo: string): Promise<Persona> {
  const { id } = await crearUsuarioDePrueba({ nombre, correo, clave: 'clave-de-prueba-larga' });
  return { id, nombre };
}

/** El instante `minutos` después de T0. */
function minuto(minutos: number): Date {
  return new Date(T0.getTime() + minutos * 60_000);
}

/** Adelanta el reloj: los movimientos de una tarjeta quedan en orden. */
function avanzar(minutos: number): void {
  vi.setSystemTime(minuto(minutos));
}

function contexto(
  quien: Persona,
  permisos: readonly ClaveDePermiso[],
  alcance: readonly string[] = TODO_EL_PAIS,
): ContextoDeUsuario {
  return {
    id: quien.id,
    nombre: quien.nombre,
    rol: 'Rol de prueba',
    permisos: new Set(permisos),
    alcances: new Map(permisos.map((permiso) => [permiso, alcance])),
  };
}

/** Gestiona las tarjetas en todo el país: las registra, las ve y cambia su estado. */
function gestor(): ContextoDeUsuario {
  return contexto(gestion, ['tarjetas.ver', 'tarjetas.crear', 'tarjetas.cambiar_estado']);
}

/** Ve las tarjetas y cambia su estado solo en el Biobío. */
function gestorDelBiobio(): ContextoDeUsuario {
  return contexto(encargado, ['tarjetas.ver', 'tarjetas.cambiar_estado'], BIOBIO);
}

/** Las acciones ejecutadas como `usuario`, con la bitácora de la aplicación. */
function accionesComo(
  usuario: ContextoDeUsuario,
  enTransaccion: DependenciasDelCliente['enTransaccion'] = transaccionDeLaAplicacion,
) {
  const definirAccion = crearClienteDeAcciones({
    obtenerSesion: () => Promise.resolve(usuario),
    obtenerOrigen: () =>
      Promise.resolve({ ip: '203.0.113.7', agenteUsuario: 'Navegador de prueba' }),
    bitacora: bitacoraDeLaAplicacion,
    enTransaccion,
    registro: crearRegistro({ nivel: 'silent' }),
    exigirLimite: () => Promise.resolve(),
  });
  const adquisicion = accionesDeCatalogosDeAdquisicion;
  return {
    registrarTarjeta: definirAccion(accionesDeTarjetas.registrarTarjeta),
    bloquear: definirAccion(accionesDeTarjetas.bloquearTarjeta),
    desbloquear: definirAccion(accionesDeTarjetas.desbloquearTarjeta),
    anular: definirAccion(accionesDeTarjetas.anularTarjeta),
    cambiarSubestado: definirAccion(accionesDeTarjetas.cambiarSubestado),
    crearProveedor: definirAccion(adquisicion.crearProveedor),
    crearOrigen: definirAccion(adquisicion.crearOrigen),
    crearImputacion: definirAccion(adquisicion.crearImputacion),
    crearCuenta: definirAccion(adquisicion.crearCuenta),
    cambiarEstadoDeUnidad: definirAccion(accionesDeUnidades.cambiarEstadoDeUnidad),
  };
}

function datos<T>(resultado: ResultadoDeAccion<T>): T {
  if (!resultado.ok) {
    throw new Error(`Acción rechazada: ${resultado.error.tipo} ${JSON.stringify(resultado.error)}`);
  }
  return resultado.datos;
}

function rechazo(resultado: ResultadoDeAccion<unknown>) {
  if (resultado.ok) throw new Error('Se esperaba que la acción se rechazara.');
  return resultado.error;
}

/** Un valor de catálogo por su código, por ejemplo el motivo «Robo». */
async function valor(clave: string, codigo: string): Promise<string> {
  const fila = await db.itemCatalogo.findFirstOrThrow({
    where: { catalogo: { clave }, codigo },
    select: { id: true },
  });
  return fila.id;
}

/** Un valor activo de cada catálogo de la adquisición, creado por la administración. */
async function crearCatalogos(): Promise<Catalogos> {
  const acciones = accionesComo(contexto(administracion, ['admin.catalogos']));
  const { id: proveedorId } = datos(
    await acciones.crearProveedor({
      rut: '76.123.456-0',
      razonSocial: 'Tarjetas del Sur SpA',
      nombreFantasia: 'SurCard',
    }),
  );
  const { id: origenId } = datos(
    await acciones.crearOrigen({
      tipo: 'ORDEN_COMPRA',
      numero: '4512-118-SE26',
      descripcion: 'Compra de tarjetas para el segundo semestre',
      fecha: '2026-11-20',
      proveedorId,
      montoTotal: '15.000.000',
    }),
  );
  const { id: imputacionId } = datos(
    await acciones.crearImputacion({
      codigo: '24.01.004',
      subtitulo: '24',
      item: '01',
      asignacion: '004',
      denominacion: 'Programa de apoyo a residencias',
    }),
  );
  const { id: cuentaId } = datos(
    await acciones.crearCuenta({ codigo: '5310101', nombre: 'Gastos en bienes de consumo' }),
  );
  return { proveedorId, origenId, imputacionId, cuentaId };
}

/** Registra una tarjeta Disponible en la unidad `codigoDeUnidad`, como lo hace el formulario. */
async function registrar(
  identificador: string,
  codigoDeUnidad = 'R08',
  cambios: Record<string, unknown> = {},
): Promise<Tarjeta> {
  catalogos ??= await crearCatalogos();
  const unidad = await db.unidadOrganizacional.findUniqueOrThrow({
    where: { codigo: codigoDeUnidad },
  });
  return datos(
    await accionesComo(gestor()).registrarTarjeta({
      identificador,
      proveedorId: catalogos.proveedorId,
      origenId: catalogos.origenId,
      montoInicial: '50.000',
      imputacionId: catalogos.imputacionId,
      cuentaContableId: catalogos.cuentaId,
      fechaAdquisicion: '2026-11-25',
      fechaVencimiento: '2027-12-31',
      unidadCustodiaId: unidad.id,
      ...cambios,
    }),
  );
}

/**
 * Deja la tarjeta en un estado que T2.2 todavía no alcanza con una acción (Asignada llega con T3.2),
 * escribiendo directamente en la base.
 */
async function dejarEn(tarjeta: Tarjeta, estado: 'ASIGNADA' | 'VENCIDA'): Promise<void> {
  await db.tarjeta.update({ where: { id: tarjeta.id }, data: { estado } });
}

function leer(tarjeta: Tarjeta) {
  return db.tarjeta.findUniqueOrThrow({
    where: { id: tarjeta.id },
    select: { estado: true, estadoPrevio: true, subestadoId: true, version: true },
  });
}

/** Movimientos de la tarjeta, del más antiguo al más reciente. */
function movimientosDe(tarjeta: Tarjeta) {
  return db.movimientoTarjeta.findMany({
    where: { tarjetaId: tarjeta.id },
    orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
  });
}

/** Eventos de la bitácora de la tarjeta, del más antiguo al más reciente. */
function eventosDe(tarjeta: Tarjeta) {
  return db.eventoAuditoria.findMany({
    where: { entidadTipo: 'Tarjeta', entidadId: tarjeta.id },
    orderBy: { id: 'asc' },
  });
}

function movimientos(busqueda: ParametrosDeBusqueda = {}) {
  return leerParametrosDeListado(busqueda, LISTADO_DE_MOVIMIENTOS);
}

function historial(busqueda: ParametrosDeBusqueda = {}) {
  return leerParametrosDeListado(busqueda, LISTADO_DEL_HISTORIAL);
}

describe('C.8 bloquear, desbloquear y anular', () => {
  test('C.8 RN-04 RN-05 bloquea una tarjeta Disponible con su motivo y su subestado, y al desbloquearla vuelve a Disponible; cada cambio deja su movimiento y su evento', async () => {
    const tarjeta = await registrar('GC-0001');
    const robo = await valor('MOTIVO_BLOQUEO', 'ROBO');
    const robada = await valor('SUBESTADO_TARJETA', 'ROBADA');
    const acciones = accionesComo(gestor());

    avanzar(1);
    expect(
      datos(
        await acciones.bloquear({
          tarjetaId: tarjeta.id,
          version: 0,
          motivoId: robo,
          detalle: '',
          subestadoId: robada,
        }),
      ),
    ).toEqual({ id: tarjeta.id, estado: 'BLOQUEADA', version: 1 });
    expect(await leer(tarjeta)).toEqual({
      estado: 'BLOQUEADA',
      estadoPrevio: 'DISPONIBLE',
      subestadoId: robada,
      version: 1,
    });

    avanzar(2);
    expect(
      datos(
        await acciones.desbloquear({
          tarjetaId: tarjeta.id,
          version: 1,
          detalle: RECUPERADA,
          subestadoId: '',
        }),
      ),
    ).toEqual({ id: tarjeta.id, estado: 'DISPONIBLE', version: 2 });
    expect(await leer(tarjeta)).toEqual({
      estado: 'DISPONIBLE',
      estadoPrevio: null,
      subestadoId: null,
      version: 2,
    });

    const [registro, bloqueo, desbloqueo, ...otros] = await movimientosDe(tarjeta);
    expect(otros).toEqual([]);
    expect(registro).toMatchObject({ tipo: 'REGISTRO', estadoNuevo: 'DISPONIBLE', fecha: T0 });
    expect(bloqueo).toMatchObject({
      tipo: 'CAMBIO_ESTADO',
      estadoAnterior: 'DISPONIBLE',
      estadoNuevo: 'BLOQUEADA',
      motivoId: robo,
      subestadoId: robada,
      detalle: null,
      usuarioId: gestion.id,
      fecha: minuto(1),
    });
    expect(desbloqueo).toMatchObject({
      tipo: 'CAMBIO_ESTADO',
      estadoAnterior: 'BLOQUEADA',
      estadoNuevo: 'DISPONIBLE',
      motivoId: null,
      subestadoId: null,
      detalle: RECUPERADA,
      usuarioId: gestion.id,
      fecha: minuto(2),
    });

    const eventos = await eventosDe(tarjeta);
    expect(eventos.map(({ accion }) => accion)).toEqual(['REGISTRAR', 'BLOQUEAR', 'DESBLOQUEAR']);
    expect(eventos[1]).toMatchObject({
      modulo: 'tarjetas',
      resultado: 'OK',
      usuarioId: gestion.id,
      entidadFolio: 'GC-0001',
      descripcion: 'Bloqueó la tarjeta GC-0001',
      datosAntes: { estado: 'Disponible', subestado: null },
      datosDespues: { estado: 'Bloqueada', subestado: 'Robada', motivo: 'Robo' },
    });
    expect(eventos[2]).toMatchObject({
      resultado: 'OK',
      descripcion: 'Desbloqueó la tarjeta GC-0001',
      datosAntes: { estado: 'Bloqueada', subestado: 'Robada' },
      datosDespues: { estado: 'Disponible', subestado: null, detalle: RECUPERADA },
    });
  });

  test('C.8 RN-04 RN-05 una tarjeta Asignada que se bloquea vuelve a Asignada al desbloquearla', async () => {
    const tarjeta = await registrar('GC-0001');
    await dejarEn(tarjeta, 'ASIGNADA');
    const acciones = accionesComo(gestor());

    datos(
      await acciones.bloquear({
        tarjetaId: tarjeta.id,
        version: 0,
        motivoId: await valor('MOTIVO_BLOQUEO', 'REVISION_ADMINISTRATIVA'),
        detalle: 'Revisión de la rendición pendiente.',
        subestadoId: '',
      }),
    );
    expect(await leer(tarjeta)).toMatchObject({ estado: 'BLOQUEADA', estadoPrevio: 'ASIGNADA' });

    expect(
      datos(
        await acciones.desbloquear({
          tarjetaId: tarjeta.id,
          version: 1,
          detalle: 'La revisión terminó sin observaciones.',
          subestadoId: '',
        }),
      ),
    ).toMatchObject({ estado: 'ASIGNADA', version: 2 });
    expect(await leer(tarjeta)).toEqual({
      estado: 'ASIGNADA',
      estadoPrevio: null,
      subestadoId: null,
      version: 2,
    });
  });

  test('C.8 RN-03 RN-13 anula una tarjeta Disponible; Anulada es un estado final y la tarjeta ya no cambia de estado', async () => {
    const tarjeta = await registrar('GC-0001');
    const errorDeRegistro = await valor('MOTIVO_ANULACION', 'ERROR_DE_REGISTRO');
    const acciones = accionesComo(gestor());

    avanzar(1);
    expect(
      datos(
        await acciones.anular({
          tarjetaId: tarjeta.id,
          version: 0,
          motivoId: errorDeRegistro,
          detalle: 'Se registró con el monto equivocado.',
          subestadoId: '',
        }),
      ),
    ).toEqual({ id: tarjeta.id, estado: 'ANULADA', version: 1 });
    expect((await movimientosDe(tarjeta))[1]).toMatchObject({
      tipo: 'CAMBIO_ESTADO',
      estadoAnterior: 'DISPONIBLE',
      estadoNuevo: 'ANULADA',
      motivoId: errorDeRegistro,
      detalle: 'Se registró con el monto equivocado.',
      usuarioId: gestion.id,
    });
    expect((await eventosDe(tarjeta))[1]).toMatchObject({
      accion: 'ANULAR',
      descripcion: 'Anuló la tarjeta GC-0001',
      datosDespues: {
        estado: 'Anulada',
        subestado: null,
        motivo: 'Error de registro',
        detalle: 'Se registró con el monto equivocado.',
      },
    });

    const final = {
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'La tarjeta está «Anulada», un estado final: ya no cambia de estado.',
    };
    const base = { tarjetaId: tarjeta.id, version: 1, detalle: '', subestadoId: '' };
    const robo = await valor('MOTIVO_BLOQUEO', 'ROBO');
    expect(rechazo(await acciones.bloquear({ ...base, motivoId: robo }))).toMatchObject(final);
    expect(rechazo(await acciones.anular({ ...base, motivoId: errorDeRegistro }))).toMatchObject(
      final,
    );
    expect(rechazo(await acciones.desbloquear({ ...base, detalle: RECUPERADA }))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'Una tarjeta «Anulada» no se puede desbloquear.',
    });
    expect(await leer(tarjeta)).toMatchObject({ estado: 'ANULADA', version: 1 });
    expect(await movimientosDe(tarjeta)).toHaveLength(2);
  });

  test('C.8 RN-06 anula una tarjeta Bloqueada, que pierde el estado al que volvía y su subestado', async () => {
    const tarjeta = await registrar('GC-0001');
    const acciones = accionesComo(gestor());
    datos(
      await acciones.bloquear({
        tarjetaId: tarjeta.id,
        version: 0,
        motivoId: await valor('MOTIVO_BLOQUEO', 'EXTRAVIO'),
        detalle: '',
        subestadoId: await valor('SUBESTADO_TARJETA', 'EXTRAVIADA'),
      }),
    );

    datos(
      await acciones.anular({
        tarjetaId: tarjeta.id,
        version: 1,
        motivoId: await valor('MOTIVO_ANULACION', 'OTRO'),
        detalle: 'No apareció después de treinta días de búsqueda.',
        subestadoId: '',
      }),
    );
    expect(await leer(tarjeta)).toEqual({
      estado: 'ANULADA',
      estadoPrevio: null,
      subestadoId: null,
      version: 2,
    });
  });

  test('C.8 rechaza los cambios que la tabla de transiciones no permite, sin tocar la tarjeta', async () => {
    const disponible = await registrar('GC-0001');
    const asignada = await registrar('GC-0002');
    const vencida = await registrar('GC-0003');
    const bloqueada = await registrar('GC-0004');
    await dejarEn(asignada, 'ASIGNADA');
    await dejarEn(vencida, 'VENCIDA');
    const robo = await valor('MOTIVO_BLOQUEO', 'ROBO');
    const errorDeRegistro = await valor('MOTIVO_ANULACION', 'ERROR_DE_REGISTRO');
    const acciones = accionesComo(gestor());
    datos(
      await acciones.bloquear({
        tarjetaId: bloqueada.id,
        version: 0,
        motivoId: robo,
        detalle: '',
        subestadoId: '',
      }),
    );
    const negocio = (mensaje: string) => ({ tipo: 'REGLA_DE_NEGOCIO', mensaje });
    const pedido = (tarjeta: Tarjeta, version = 0) => ({
      tarjetaId: tarjeta.id,
      version,
      detalle: RECUPERADA,
      subestadoId: '',
    });

    expect(rechazo(await acciones.desbloquear(pedido(disponible)))).toMatchObject(
      negocio('Una tarjeta «Disponible» no se puede desbloquear.'),
    );
    expect(
      rechazo(await acciones.bloquear({ ...pedido(bloqueada, 1), motivoId: robo })),
    ).toMatchObject(negocio('La tarjeta ya está «Bloqueada».'));
    expect(
      rechazo(await acciones.anular({ ...pedido(asignada), motivoId: errorDeRegistro })),
    ).toMatchObject(negocio('Una tarjeta «Asignada» no se puede anular.'));
    expect(
      rechazo(await acciones.anular({ ...pedido(vencida), motivoId: errorDeRegistro })),
    ).toMatchObject(negocio('Una tarjeta «Vencida» no se puede anular.'));
    expect(rechazo(await acciones.bloquear({ ...pedido(vencida), motivoId: robo }))).toMatchObject(
      negocio('Una tarjeta «Vencida» no se puede bloquear.'),
    );
    expect(rechazo(await acciones.desbloquear(pedido(vencida)))).toMatchObject(
      negocio('Una tarjeta «Vencida» no se puede desbloquear.'),
    );

    expect(await leer(disponible)).toMatchObject({ estado: 'DISPONIBLE', version: 0 });
    expect(await leer(asignada)).toMatchObject({ estado: 'ASIGNADA', version: 0 });
    expect(await leer(vencida)).toMatchObject({ estado: 'VENCIDA', version: 0 });
    expect(await leer(bloqueada)).toMatchObject({ estado: 'BLOQUEADA', version: 1 });
    // Cuatro registros y un bloqueo.
    expect(await db.movimientoTarjeta.count()).toBe(5);
  });

  test('C.8 exige el motivo: uno del catálogo de la acción al bloquear y anular, el detalle con «Otro», y uno escrito al desbloquear y al cambiar el subestado', async () => {
    const tarjeta = await registrar('GC-0001');
    const acciones = accionesComo(gestor());
    const otro = await valor('MOTIVO_BLOQUEO', 'OTRO');
    const base = { tarjetaId: tarjeta.id, version: 0, detalle: '', subestadoId: '' };

    expect(rechazo(await acciones.bloquear({ ...base, motivoId: '' }))).toMatchObject({
      tipo: 'VALIDACION',
      campos: { motivoId: ['Elija el motivo del bloqueo.'] },
    });
    expect(rechazo(await acciones.anular({ ...base, motivoId: '' }))).toMatchObject({
      tipo: 'VALIDACION',
      campos: { motivoId: ['Elija el motivo de la anulación.'] },
    });
    // Un motivo de anulación no sirve para bloquear.
    expect(
      rechazo(
        await acciones.bloquear({
          ...base,
          motivoId: await valor('MOTIVO_ANULACION', 'ERROR_DE_REGISTRO'),
        }),
      ),
    ).toMatchObject({ tipo: 'VALIDACION', campos: { motivoId: ['Elija un valor de la lista.'] } });
    expect(rechazo(await acciones.bloquear({ ...base, motivoId: otro }))).toMatchObject({
      tipo: 'VALIDACION',
      campos: { detalle: ['Con el motivo «Otro», escriba el detalle.'] },
    });
    expect(
      rechazo(await acciones.bloquear({ ...base, motivoId: otro, detalle: 'Corto' })),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { detalle: ['El motivo debe tener al menos 10 caracteres.'] },
    });
    expect(rechazo(await acciones.desbloquear(base))).toMatchObject({
      tipo: 'VALIDACION',
      campos: { detalle: ['Indique el motivo.'] },
    });
    expect(
      rechazo(
        await acciones.cambiarSubestado({
          ...base,
          subestadoId: await valor('SUBESTADO_TARJETA', 'EN_TRANSITO'),
        }),
      ),
    ).toMatchObject({ tipo: 'VALIDACION', campos: { detalle: ['Indique el motivo.'] } });

    expect(await leer(tarjeta)).toMatchObject({ estado: 'DISPONIBLE', version: 0 });
    expect(await movimientosDe(tarjeta)).toHaveLength(1);
  });
});

describe('L.4 subestados y configuración', () => {
  test('L.4 cambiar el subestado lo cambia o lo quita sin cambiar el estado, con su movimiento y su evento', async () => {
    const tarjeta = await registrar('GC-0001');
    const enTransito = await valor('SUBESTADO_TARJETA', 'EN_TRANSITO');
    const acciones = accionesComo(gestor());

    avanzar(1);
    expect(
      datos(
        await acciones.cambiarSubestado({
          tarjetaId: tarjeta.id,
          version: 0,
          subestadoId: enTransito,
          detalle: 'Va camino a la residencia de Los Ángeles.',
        }),
      ),
    ).toEqual({ id: tarjeta.id, estado: 'DISPONIBLE', version: 1 });
    expect(await leer(tarjeta)).toEqual({
      estado: 'DISPONIBLE',
      estadoPrevio: null,
      subestadoId: enTransito,
      version: 1,
    });
    expect(
      rechazo(
        await acciones.cambiarSubestado({
          tarjetaId: tarjeta.id,
          version: 1,
          subestadoId: enTransito,
          detalle: 'Va camino a la residencia de Los Ángeles.',
        }),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { subestadoId: ['La tarjeta ya tiene este subestado. Elija otro.'] },
    });

    avanzar(2);
    datos(
      await acciones.cambiarSubestado({
        tarjetaId: tarjeta.id,
        version: 1,
        subestadoId: '',
        detalle: 'Llegó a la residencia de Los Ángeles.',
      }),
    );
    expect(await leer(tarjeta)).toMatchObject({ estado: 'DISPONIBLE', subestadoId: null });
    expect(
      rechazo(
        await acciones.cambiarSubestado({
          tarjetaId: tarjeta.id,
          version: 2,
          subestadoId: '',
          detalle: 'Llegó a la residencia de Los Ángeles.',
        }),
      ),
    ).toMatchObject({ campos: { subestadoId: ['La tarjeta no tiene subestado.'] } });

    const [, cambio, retiro] = await movimientosDe(tarjeta);
    expect(cambio).toMatchObject({
      tipo: 'CAMBIO_SUBESTADO',
      estadoAnterior: 'DISPONIBLE',
      estadoNuevo: 'DISPONIBLE',
      subestadoId: enTransito,
      detalle: 'Va camino a la residencia de Los Ángeles.',
      usuarioId: gestion.id,
      fecha: minuto(1),
    });
    expect(retiro).toMatchObject({ tipo: 'CAMBIO_SUBESTADO', subestadoId: null, fecha: minuto(2) });
    const eventos = await eventosDe(tarjeta);
    expect(eventos.map(({ accion }) => accion)).toEqual([
      'REGISTRAR',
      'CAMBIAR_SUBESTADO',
      'CAMBIAR_SUBESTADO',
    ]);
    expect(eventos[1]).toMatchObject({
      descripcion: 'Cambió el subestado de la tarjeta GC-0001',
      datosAntes: { subestado: null },
      datosDespues: {
        subestado: 'En tránsito',
        detalle: 'Va camino a la residencia de Los Ángeles.',
      },
    });
    expect(eventos[2]).toMatchObject({
      datosAntes: { subestado: 'En tránsito' },
      datosDespues: { subestado: null },
    });
  });

  test('L.4 el subestado elegido debe ser del estado con que queda la tarjeta, y un cambio de estado sin subestado lo borra', async () => {
    const tarjeta = await registrar('GC-0001');
    const enTransito = await valor('SUBESTADO_TARJETA', 'EN_TRANSITO');
    const robo = await valor('MOTIVO_BLOQUEO', 'ROBO');
    const acciones = accionesComo(gestor());

    expect(
      rechazo(
        await acciones.bloquear({
          tarjetaId: tarjeta.id,
          version: 0,
          motivoId: robo,
          detalle: '',
          subestadoId: enTransito,
        }),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { subestadoId: ['«En tránsito» no es un subestado de «Bloqueada». Elija otro.'] },
    });

    datos(
      await acciones.cambiarSubestado({
        tarjetaId: tarjeta.id,
        version: 0,
        subestadoId: enTransito,
        detalle: 'Va camino a la residencia de Los Ángeles.',
      }),
    );
    datos(
      await acciones.bloquear({
        tarjetaId: tarjeta.id,
        version: 1,
        motivoId: robo,
        detalle: '',
        subestadoId: '',
      }),
    );
    expect(await leer(tarjeta)).toMatchObject({ estado: 'BLOQUEADA', subestadoId: null });
  });

  test('L.4 C.8 un motivo o un subestado que la administración desactivó se rechaza y deja de ofrecerse', async () => {
    const tarjeta = await registrar('GC-0001');
    const robo = await valor('MOTIVO_BLOQUEO', 'ROBO');
    const robada = await valor('SUBESTADO_TARJETA', 'ROBADA');
    await db.itemCatalogo.updateMany({
      where: { id: { in: [robo, robada] } },
      data: { activo: false },
    });
    const acciones = accionesComo(gestor());
    const base = { tarjetaId: tarjeta.id, version: 0, detalle: '', subestadoId: '' };

    expect(rechazo(await acciones.bloquear({ ...base, motivoId: robo }))).toMatchObject({
      tipo: 'VALIDACION',
      campos: { motivoId: ['«Robo» está desactivado. Elija otro.'] },
    });
    expect(
      rechazo(
        await acciones.bloquear({
          ...base,
          motivoId: await valor('MOTIVO_BLOQUEO', 'EXTRAVIO'),
          subestadoId: robada,
        }),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { subestadoId: ['«Robada» está desactivado. Elija otro.'] },
    });

    const ficha = await obtenerFichaDeTarjeta(gestor(), tarjeta.id);
    expect(ficha?.acciones.bloquear?.motivos.map(({ etiqueta }) => etiqueta)).toEqual([
      'Extravío',
      'Revisión administrativa',
      'Otro',
    ]);
    expect(ficha?.acciones.bloquear?.subestados.map(({ etiqueta }) => etiqueta)).toEqual([
      'Extraviada',
      'Dañada',
    ]);
  });

  test('L.4 C.8 una transición que la administración deshabilitó se rechaza y la ficha deja de ofrecerla; los mensajes usan las etiquetas configuradas', async () => {
    const tarjeta = await registrar('GC-0001');
    await db.transicionConfig.updateMany({
      where: { entidad: 'TARJETA', desde: 'DISPONIBLE', hacia: 'BLOQUEADA' },
      data: { activa: false },
    });
    await db.estadoConfig.updateMany({
      where: { entidad: 'TARJETA', codigo: 'DISPONIBLE' },
      data: { etiqueta: 'Libre' },
    });

    expect(
      rechazo(
        await accionesComo(gestor()).bloquear({
          tarjetaId: tarjeta.id,
          version: 0,
          motivoId: await valor('MOTIVO_BLOQUEO', 'ROBO'),
          detalle: '',
          subestadoId: '',
        }),
      ),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'La administración deshabilitó «Bloquear» para las tarjetas «Libre».',
    });
    const ficha = await obtenerFichaDeTarjeta(gestor(), tarjeta.id);
    expect(ficha?.estado).toMatchObject({ codigo: 'DISPONIBLE', etiqueta: 'Libre' });
    expect(ficha?.acciones.bloquear).toBeNull();
    expect(ficha?.acciones.anular).not.toBeNull();
  });
});

describe('C.8 C.9 ficha, permiso y alcance', () => {
  test('C.8 la ficha ofrece solo las acciones que permiten el estado de la tarjeta y la tabla de transiciones', async () => {
    const tarjeta = await registrar('GC-0001');
    const acciones = accionesComo(gestor());
    const etiquetas = (opciones: readonly { etiqueta: string }[] | undefined) =>
      opciones?.map(({ etiqueta }) => etiqueta);

    const disponible = await obtenerFichaDeTarjeta(gestor(), tarjeta.id);
    expect(disponible).toMatchObject({
      identificador: 'GC-0001',
      version: 0,
      montoInicial: 50000,
      fechaVencimiento: new Date('2027-12-31T00:00:00.000Z'),
      estado: { codigo: 'DISPONIBLE', etiqueta: 'Disponible' },
      subestado: null,
      unidad: { codigo: 'R08' },
    });
    expect(etiquetas(disponible?.acciones.bloquear?.motivos)).toEqual([
      'Extravío',
      'Robo',
      'Revisión administrativa',
      'Otro',
    ]);
    expect(
      disponible?.acciones.bloquear?.motivos
        .filter(({ exigeDetalle }) => exigeDetalle)
        .map(({ etiqueta }) => etiqueta),
    ).toEqual(['Otro']);
    expect(etiquetas(disponible?.acciones.bloquear?.subestados)).toEqual([
      'Extraviada',
      'Robada',
      'Dañada',
    ]);
    expect(etiquetas(disponible?.acciones.anular?.motivos)).toEqual([
      'Error de registro',
      'Tarjeta defectuosa',
      'Otro',
    ]);
    expect(disponible?.acciones.desbloquear).toBeNull();
    expect(etiquetas(disponible?.acciones.cambiarSubestado?.subestados)).toEqual(['En tránsito']);

    datos(
      await acciones.bloquear({
        tarjetaId: tarjeta.id,
        version: 0,
        motivoId: await valor('MOTIVO_BLOQUEO', 'ROBO'),
        detalle: '',
        subestadoId: await valor('SUBESTADO_TARJETA', 'ROBADA'),
      }),
    );
    const bloqueada = await obtenerFichaDeTarjeta(gestor(), tarjeta.id);
    expect(bloqueada).toMatchObject({
      version: 1,
      estado: { codigo: 'BLOQUEADA', etiqueta: 'Bloqueada' },
      subestado: { nombre: 'Robada' },
    });
    expect(bloqueada?.acciones.bloquear).toBeNull();
    expect(bloqueada?.acciones.desbloquear).toMatchObject({ estadoAlQueVuelve: 'Disponible' });
    expect(etiquetas(bloqueada?.acciones.desbloquear?.subestados)).toEqual(['En tránsito']);
    expect(bloqueada?.acciones.anular).not.toBeNull();
    expect(etiquetas(bloqueada?.acciones.cambiarSubestado?.subestados)).toEqual([
      'Extraviada',
      'Robada',
      'Dañada',
    ]);

    datos(
      await acciones.anular({
        tarjetaId: tarjeta.id,
        version: 1,
        motivoId: await valor('MOTIVO_ANULACION', 'ERROR_DE_REGISTRO'),
        detalle: '',
        subestadoId: '',
      }),
    );
    expect((await obtenerFichaDeTarjeta(gestor(), tarjeta.id))?.acciones).toEqual(NINGUNA_ACCION);
  });

  test('C.8 sin el permiso para cambiar el estado, bloquear, desbloquear, anular y cambiar el subestado se rechazan, y la ficha no los ofrece', async () => {
    const tarjeta = await registrar('GC-0001');
    const soloVer = contexto(encargado, ['tarjetas.ver']);
    const acciones = accionesComo(soloVer);
    const base = { tarjetaId: tarjeta.id, version: 0, subestadoId: '' };
    const robo = await valor('MOTIVO_BLOQUEO', 'ROBO');
    const errorDeRegistro = await valor('MOTIVO_ANULACION', 'ERROR_DE_REGISTRO');

    expect(
      rechazo(await acciones.bloquear({ ...base, motivoId: robo, detalle: '' })),
    ).toMatchObject(SIN_PERMISO);
    expect(rechazo(await acciones.desbloquear({ ...base, detalle: RECUPERADA }))).toMatchObject(
      SIN_PERMISO,
    );
    expect(
      rechazo(await acciones.anular({ ...base, motivoId: errorDeRegistro, detalle: '' })),
    ).toMatchObject(SIN_PERMISO);
    expect(
      rechazo(
        await acciones.cambiarSubestado({
          ...base,
          subestadoId: await valor('SUBESTADO_TARJETA', 'EN_TRANSITO'),
          detalle: 'Va camino a la residencia.',
        }),
      ),
    ).toMatchObject(SIN_PERMISO);

    expect(await leer(tarjeta)).toMatchObject({ estado: 'DISPONIBLE', version: 0 });
    expect(await movimientosDe(tarjeta)).toHaveLength(1);
    const ficha = await obtenerFichaDeTarjeta(soloVer, tarjeta.id);
    expect(ficha?.identificador).toBe('GC-0001');
    expect(ficha?.acciones).toEqual(NINGUNA_ACCION);
  });

  test('C.8 C.9 fuera de su alcance, cambiar el estado de una tarjeta de otra región responde «no encontrado», y su ficha y sus historiales no existen', async () => {
    const metropolitana = await registrar('GC-0001', 'R13');
    const delBiobio = await registrar('GC-0002', 'R08');
    const acciones = accionesComo(gestorDelBiobio());
    const robo = await valor('MOTIVO_BLOQUEO', 'ROBO');
    const base = { tarjetaId: metropolitana.id, version: 0, subestadoId: '' };

    expect(
      rechazo(await acciones.bloquear({ ...base, motivoId: robo, detalle: '' })),
    ).toMatchObject(NO_ENCONTRADO);
    expect(rechazo(await acciones.desbloquear({ ...base, detalle: RECUPERADA }))).toMatchObject(
      NO_ENCONTRADO,
    );
    expect(
      rechazo(
        await acciones.anular({
          ...base,
          motivoId: await valor('MOTIVO_ANULACION', 'ERROR_DE_REGISTRO'),
          detalle: '',
        }),
      ),
    ).toMatchObject(NO_ENCONTRADO);
    expect(
      rechazo(
        await acciones.cambiarSubestado({
          ...base,
          subestadoId: await valor('SUBESTADO_TARJETA', 'EN_TRANSITO'),
          detalle: 'Va camino a la residencia.',
        }),
      ),
    ).toMatchObject(NO_ENCONTRADO);
    expect(await leer(metropolitana)).toMatchObject({ estado: 'DISPONIBLE', version: 0 });

    expect(await obtenerFichaDeTarjeta(gestorDelBiobio(), metropolitana.id)).toBeNull();
    expect(
      await listarMovimientosDeTarjeta(gestorDelBiobio(), metropolitana.id, movimientos()),
    ).toBeNull();
    expect(await historialDeTarjeta(gestorDelBiobio(), metropolitana.id, historial())).toBeNull();
    // Un identificador que no es de ninguna tarjeta tampoco existe.
    expect(await obtenerFichaDeTarjeta(gestor(), 'no-es-una-tarjeta')).toBeNull();
    expect(
      rechazo(
        await accionesComo(gestor()).bloquear({
          ...base,
          tarjetaId: '0190f5a0-0000-7000-8000-000000000099',
          motivoId: robo,
          detalle: '',
        }),
      ),
    ).toMatchObject(NO_ENCONTRADO);

    // En su región, sí.
    datos(
      await acciones.bloquear({ ...base, tarjetaId: delBiobio.id, motivoId: robo, detalle: '' }),
    );
    expect(await leer(delBiobio)).toMatchObject({ estado: 'BLOQUEADA' });

    // Quien ve todo el país pero cambia el estado solo en el Biobío ve la ficha sin acciones.
    const mixto: ContextoDeUsuario = {
      ...gestorDelBiobio(),
      alcances: new Map([
        ['tarjetas.ver', TODO_EL_PAIS],
        ['tarjetas.cambiar_estado', BIOBIO],
      ]),
    };
    expect((await obtenerFichaDeTarjeta(mixto, metropolitana.id))?.acciones).toEqual(
      NINGUNA_ACCION,
    );
    expect(
      rechazo(await accionesComo(mixto).bloquear({ ...base, motivoId: robo, detalle: '' })),
    ).toMatchObject(NO_ENCONTRADO);
  });
});

describe('C.8 cambios simultáneos', () => {
  test('C.8 dos cambios simultáneos sobre la misma tarjeta no se pisan: el primero se guarda y el segundo pide recargar', async () => {
    const tarjeta = await registrar('GC-0001');
    const robo = await valor('MOTIVO_BLOQUEO', 'ROBO');
    const errorDeRegistro = await valor('MOTIVO_ANULACION', 'ERROR_DE_REGISTRO');

    // El bloqueo hace su cambio y espera antes de confirmar, con la fila de la tarjeta tomada.
    let confirmar: () => void = () => undefined;
    const puedeConfirmar = new Promise<void>((resolver) => {
      confirmar = resolver;
    });
    const esperaAntesDeConfirmar: DependenciasDelCliente['enTransaccion'] = (trabajo) =>
      db.$transaction(async (tx) => {
        const resultado = await trabajo(tx);
        await puedeConfirmar;
        return resultado;
      });
    const bloqueo = accionesComo(gestor(), esperaAntesDeConfirmar).bloquear({
      tarjetaId: tarjeta.id,
      version: 0,
      motivoId: robo,
      detalle: '',
      subestadoId: '',
    });
    await esperarA(async () => (await leerBloqueos('tarjeta')) > 0);

    // La anulación leyó la misma versión: queda esperando la fila hasta que el bloqueo confirma.
    const anulacion = accionesComo(gestorDelBiobio()).anular({
      tarjetaId: tarjeta.id,
      version: 0,
      motivoId: errorDeRegistro,
      detalle: '',
      subestadoId: '',
    });
    await esperarA(async () => (await esperandoUnaFila()) > 0);
    confirmar();

    expect(datos(await bloqueo)).toMatchObject({ estado: 'BLOQUEADA', version: 1 });
    expect(rechazo(await anulacion)).toMatchObject(CONFLICTO);
    expect(await leer(tarjeta)).toMatchObject({ estado: 'BLOQUEADA', version: 1 });
    expect((await movimientosDe(tarjeta)).map(({ tipo }) => tipo)).toEqual([
      'REGISTRO',
      'CAMBIO_ESTADO',
    ]);
    const eventos = await eventosDe(tarjeta);
    expect(
      eventos.filter(({ resultado }) => resultado === 'OK').map(({ accion }) => accion),
    ).toEqual(['REGISTRAR', 'BLOQUEAR']);

    // Con la versión vieja, también pide recargar.
    expect(
      rechazo(
        await accionesComo(gestor()).desbloquear({
          tarjetaId: tarjeta.id,
          version: 0,
          detalle: RECUPERADA,
          subestadoId: '',
        }),
      ),
    ).toMatchObject(CONFLICTO);
  });
});

/** Espera hasta que `condicion` se cumpla, o falla a los 5 segundos. */
async function esperarA(condicion: () => Promise<boolean>): Promise<void> {
  const limite = performance.now() + 5_000;
  while (!(await condicion())) {
    if (performance.now() > limite) throw new Error('La condición no se cumplió a tiempo.');
    await new Promise((resolver) => setTimeout(resolver, 20));
  }
}

/** Bloqueos de fila tomados sobre `tabla` por una transacción abierta. */
async function leerBloqueos(tabla: string): Promise<number> {
  const [fila] = await clienteDueno().$queryRaw<{ cantidad: bigint }[]>`
    SELECT count(*) AS cantidad
      FROM pg_locks l
      JOIN pg_class c ON c.oid = l.relation
     WHERE c.relname = ${tabla} AND l.mode = 'RowExclusiveLock' AND l.granted`;
  return Number(fila?.cantidad ?? 0);
}

/** Sesiones que esperan una fila tomada por otra transacción. */
async function esperandoUnaFila(): Promise<number> {
  const [fila] = await clienteDueno().$queryRaw<{ cantidad: bigint }[]>`
    SELECT count(*) AS cantidad FROM pg_locks WHERE NOT granted`;
  return Number(fila?.cantidad ?? 0);
}

describe('C.9 historial de movimientos', () => {
  test('C.9 muestra cada movimiento en orden cronológico, con usuario, fecha y motivo, y la bitácora de la tarjeta en su pestaña «Historial»', async () => {
    const tarjeta = await registrar('GC-0001');
    const acciones = accionesComo(gestor());
    avanzar(1);
    datos(
      await acciones.bloquear({
        tarjetaId: tarjeta.id,
        version: 0,
        motivoId: await valor('MOTIVO_BLOQUEO', 'EXTRAVIO'),
        detalle: 'Se perdió en el traslado.',
        subestadoId: await valor('SUBESTADO_TARJETA', 'EXTRAVIADA'),
      }),
    );
    avanzar(2);
    datos(
      await accionesComo(gestorDelBiobio()).desbloquear({
        tarjetaId: tarjeta.id,
        version: 1,
        detalle: RECUPERADA,
        subestadoId: '',
      }),
    );
    avanzar(3);
    datos(
      await acciones.anular({
        tarjetaId: tarjeta.id,
        version: 2,
        motivoId: await valor('MOTIVO_ANULACION', 'TARJETA_DEFECTUOSA'),
        detalle: '',
        subestadoId: '',
      }),
    );
    const biobio = await db.unidadOrganizacional.findUniqueOrThrow({ where: { codigo: 'R08' } });

    const lista = await listarMovimientosDeTarjeta(gestorDelBiobio(), tarjeta.id, movimientos());
    expect(lista?.total).toBe(4);
    expect(lista?.filas).toEqual([
      {
        id: expect.any(String),
        fecha: T0,
        tipo: 'Registro',
        estadoAnterior: null,
        estadoNuevo: { etiqueta: 'Disponible', tono: expect.any(String) },
        subestado: null,
        unidadOrigen: null,
        unidadDestino: `R08 · ${biobio.nombre}`,
        monto: 50000,
        montoAnterior: null,
        motivo: null,
        detalle: null,
        usuario: gestion.nombre,
      },
      {
        id: expect.any(String),
        fecha: minuto(1),
        tipo: 'Cambio de estado',
        estadoAnterior: { etiqueta: 'Disponible', tono: expect.any(String) },
        estadoNuevo: { etiqueta: 'Bloqueada', tono: expect.any(String) },
        subestado: 'Extraviada',
        unidadOrigen: null,
        unidadDestino: null,
        monto: null,
        montoAnterior: null,
        motivo: 'Extravío',
        detalle: 'Se perdió en el traslado.',
        usuario: gestion.nombre,
      },
      {
        id: expect.any(String),
        fecha: minuto(2),
        tipo: 'Cambio de estado',
        estadoAnterior: { etiqueta: 'Bloqueada', tono: expect.any(String) },
        estadoNuevo: { etiqueta: 'Disponible', tono: expect.any(String) },
        subestado: null,
        unidadOrigen: null,
        unidadDestino: null,
        monto: null,
        montoAnterior: null,
        motivo: null,
        detalle: RECUPERADA,
        usuario: encargado.nombre,
      },
      {
        id: expect.any(String),
        fecha: minuto(3),
        tipo: 'Cambio de estado',
        estadoAnterior: { etiqueta: 'Disponible', tono: expect.any(String) },
        estadoNuevo: { etiqueta: 'Anulada', tono: expect.any(String) },
        subestado: null,
        unidadOrigen: null,
        unidadDestino: null,
        monto: null,
        montoAnterior: null,
        motivo: 'Tarjeta defectuosa',
        detalle: null,
        usuario: gestion.nombre,
      },
    ]);

    // Pagina en el servidor y se puede ver del más reciente al más antiguo.
    const pagina = await listarMovimientosDeTarjeta(
      gestorDelBiobio(),
      tarjeta.id,
      movimientos({ dir: 'desc', tamano: '10' }),
    );
    expect(pagina?.filas.map(({ fecha }) => fecha)).toEqual([minuto(3), minuto(2), minuto(1), T0]);

    const eventos = await historialDeTarjeta(gestorDelBiobio(), tarjeta.id, historial());
    expect(eventos?.registro).toEqual({ id: tarjeta.id, identificador: 'GC-0001' });
    expect(eventos?.filas.map(({ accion }) => accion)).toEqual([
      'ANULAR',
      'DESBLOQUEAR',
      'BLOQUEAR',
      'REGISTRAR',
    ]);
  });

  test('C.9 el registro es el primer movimiento de la tarjeta, y los movimientos no se modifican ni se eliminan', async () => {
    const tarjeta = await registrar('GC-0001');
    const [registro] = await movimientosDe(tarjeta);
    expect(registro).toMatchObject({
      tipo: 'REGISTRO',
      estadoAnterior: null,
      estadoNuevo: 'DISPONIBLE',
      monto: 50000,
      usuarioId: gestion.id,
      fecha: T0,
    });

    // La aplicación no tiene permiso para modificarlos ni borrarlos.
    const negado = /permission denied for table movimiento_tarjeta/;
    await expect(
      db.$executeRawUnsafe(
        `UPDATE movimiento_tarjeta SET detalle = 'Otro' WHERE id = $1::uuid`,
        registro?.id,
      ),
    ).rejects.toThrow(negado);
    await expect(
      db.$executeRawUnsafe(`DELETE FROM movimiento_tarjeta WHERE id = $1::uuid`, registro?.id),
    ).rejects.toThrow(negado);
    // Ni siquiera el dueño de la tabla.
    const soloInsercion = /La tabla movimiento_tarjeta solo admite inserciones/;
    await expect(
      clienteDueno().$executeRawUnsafe(
        `UPDATE movimiento_tarjeta SET detalle = 'Otro' WHERE id = $1::uuid`,
        registro?.id,
      ),
    ).rejects.toThrow(soloInsercion);
    await expect(
      clienteDueno().$executeRawUnsafe(
        `DELETE FROM movimiento_tarjeta WHERE id = $1::uuid`,
        registro?.id,
      ),
    ).rejects.toThrow(soloInsercion);
    expect(await movimientosDe(tarjeta)).toEqual([registro]);
  });

  test('C.8 una tarjeta Bloqueada guarda el estado al que vuelve, y solo ella: la base lo exige', async () => {
    const tarjeta = await registrar('GC-0001');
    await expect(
      db.tarjeta.update({ where: { id: tarjeta.id }, data: { estadoPrevio: 'DISPONIBLE' } }),
    ).rejects.toThrow(/tarjeta_estado_previo_solo_bloqueada/);
    await expect(
      db.tarjeta.update({ where: { id: tarjeta.id }, data: { estado: 'BLOQUEADA' } }),
    ).rejects.toThrow(/tarjeta_estado_previo_solo_bloqueada/);
    await expect(
      db.tarjeta.update({
        where: { id: tarjeta.id },
        data: { estado: 'BLOQUEADA', estadoPrevio: 'VENCIDA' },
      }),
    ).rejects.toThrow(/tarjeta_estado_previo_solo_bloqueada/);
    expect(await leer(tarjeta)).toMatchObject({ estado: 'DISPONIBLE', estadoPrevio: null });
  });
});

describe('C.8 RN-07 vencimiento', () => {
  test('C.8 RN-07 la tarea de las 00:10 pasa a Vencida las tarjetas cuyo vencimiento es anterior a hoy en Chile, con su movimiento y su evento a nombre de la plataforma', async () => {
    expect(TAREAS).toContain(vencimientoDeTarjetas);
    expect(vencimientoDeTarjetas).toMatchObject({
      nombre: 'tarjetas.vencer',
      horario: '10 0 * * *',
    });

    // Se registran el 30-11, cuando ninguna está vencida.
    vi.setSystemTime(new Date('2026-11-30T15:00:00.000Z'));
    const ayer = await registrar('GC-0001', 'R08', { fechaVencimiento: '2026-12-07' });
    const hoy = await registrar('GC-0002', 'R08', { fechaVencimiento: '2026-12-08' });
    const bloqueada = await registrar('GC-0003', 'R08', { fechaVencimiento: '2026-12-01' });
    const asignada = await registrar('GC-0004', 'R08', { fechaVencimiento: '2026-12-05' });
    const anulada = await registrar('GC-0005', 'R08', { fechaVencimiento: '2026-12-01' });
    const sinVencimiento = await registrar('GC-0006', 'R08', { fechaVencimiento: '' });
    const acciones = accionesComo(gestor());
    datos(
      await acciones.bloquear({
        tarjetaId: bloqueada.id,
        version: 0,
        motivoId: await valor('MOTIVO_BLOQUEO', 'EXTRAVIO'),
        detalle: '',
        subestadoId: await valor('SUBESTADO_TARJETA', 'EXTRAVIADA'),
      }),
    );
    await dejarEn(asignada, 'ASIGNADA');
    datos(
      await acciones.anular({
        tarjetaId: anulada.id,
        version: 0,
        motivoId: await valor('MOTIVO_ANULACION', 'ERROR_DE_REGISTRO'),
        detalle: '',
        subestadoId: '',
      }),
    );

    // 00:10 del 08-12 en Chile (UTC-3 en verano).
    const ahora = new Date('2026-12-08T03:10:00.000Z');
    vi.setSystemTime(ahora);
    expect(await ejecutarTarea(vencimientoDeTarjetas, ahora, db)).toBe('ejecutada');

    expect(await leer(ayer)).toMatchObject({ estado: 'VENCIDA', version: 1 });
    expect(await leer(hoy)).toMatchObject({ estado: 'DISPONIBLE', version: 0 });
    expect(await leer(bloqueada)).toEqual({
      estado: 'VENCIDA',
      estadoPrevio: null,
      subestadoId: null,
      version: 2,
    });
    expect(await leer(asignada)).toMatchObject({ estado: 'VENCIDA' });
    expect(await leer(anulada)).toMatchObject({ estado: 'ANULADA', version: 1 });
    expect(await leer(sinVencimiento)).toMatchObject({ estado: 'DISPONIBLE', version: 0 });

    expect((await movimientosDe(ayer))[1]).toMatchObject({
      tipo: 'VENCIMIENTO',
      estadoAnterior: 'DISPONIBLE',
      estadoNuevo: 'VENCIDA',
      detalle: 'Pasó su fecha de vencimiento (07-12-2026).',
      usuarioId: null,
      fecha: ahora,
    });
    expect((await movimientosDe(bloqueada))[2]).toMatchObject({
      tipo: 'VENCIMIENTO',
      estadoAnterior: 'BLOQUEADA',
      estadoNuevo: 'VENCIDA',
      detalle: 'Pasó su fecha de vencimiento (01-12-2026).',
    });
    expect((await eventosDe(ayer))[1]).toMatchObject({
      usuarioId: null,
      modulo: 'tarjetas',
      accion: 'CAMBIO_ESTADO',
      resultado: 'OK',
      entidadFolio: 'GC-0001',
      descripcion: 'Venció la tarjeta GC-0001',
      datosAntes: { estado: 'Disponible' },
      datosDespues: { estado: 'Vencida', motivo: 'Pasó su fecha de vencimiento (07-12-2026).' },
    });
    expect(
      await db.ejecucionTarea.findFirstOrThrow({ where: { tarea: 'tarjetas.vencer' } }),
    ).toMatchObject({ detalle: { vencidas: 3 } });

    // En el historial se ve a nombre de la plataforma.
    const lista = await listarMovimientosDeTarjeta(gestor(), ayer.id, movimientos());
    expect(lista?.filas.at(-1)).toMatchObject({ tipo: 'Vencimiento', usuario: null });

    // Correrla otra vez no repite nada: ni en la misma franja ni fuera del registro de la tarea.
    const movimientosAntes = await db.movimientoTarjeta.count();
    const eventosAntes = await db.eventoAuditoria.count();
    expect(await ejecutarTarea(vencimientoDeTarjetas, ahora, db)).toBe('ya-ejecutada');
    expect(await db.$transaction((tx) => vencerTarjetas(tx, ahora))).toEqual({ vencidas: 0 });
    expect(await db.movimientoTarjeta.count()).toBe(movimientosAntes);
    expect(await db.eventoAuditoria.count()).toBe(eventosAntes);
  });
});

describe('J.9 unidades que custodian tarjetas', () => {
  test('J.9 una unidad que custodia tarjetas que no están anuladas ni cerradas no se desactiva', async () => {
    const tarjeta = await registrar('GC-0001', 'R08');
    const acciones = accionesComo(contexto(administracion, ['admin.unidades']));
    const desactivar = async () => {
      const fila = await db.unidadOrganizacional.findUniqueOrThrow({ where: { codigo: 'R08' } });
      return acciones.cambiarEstadoDeUnidad({ id: fila.id, version: fila.version, activa: false });
    };

    expect(rechazo(await desactivar())).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'Custodia 1 tarjeta que no está anulada ni cerrada. No se puede desactivar mientras la custodie.',
    });

    datos(
      await accionesComo(gestor()).anular({
        tarjetaId: tarjeta.id,
        version: 0,
        motivoId: await valor('MOTIVO_ANULACION', 'ERROR_DE_REGISTRO'),
        detalle: '',
        subestadoId: '',
      }),
    );
    datos(await desactivar());
    expect(
      await db.unidadOrganizacional.findUniqueOrThrow({ where: { codigo: 'R08' } }),
    ).toMatchObject({ activa: false });
  });
});

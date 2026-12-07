import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
} from '@/server/acciones/cliente';
import { accionesDeCatalogosDeAdquisicion } from '@/server/acciones/definiciones/catalogos-de-adquisicion';
import { accionesDeTarjetas } from '@/server/acciones/definiciones/tarjetas';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { sincronizarConfiguracion } from '@/server/configuracion/sincronizar';
import {
  historialDeCuenta,
  historialDeImputacion,
  historialDeOrigen,
  historialDeProveedor,
  LISTADO_DEL_HISTORIAL,
} from '@/server/consultas/auditoria';
import { opcionesDeCatalogo } from '@/server/consultas/catalogos';
import {
  LISTADO_DE_CUENTAS,
  LISTADO_DE_IMPUTACIONES,
  LISTADO_DE_ORIGENES,
  LISTADO_DE_PROVEEDORES,
  listarCatalogosDeAdquisicion,
  listarCuentas,
  listarImputaciones,
  listarOrigenes,
  listarProveedores,
  obtenerCuenta,
  obtenerImputacion,
  obtenerOrigen,
  obtenerProveedor,
  opcionesDeProveedores,
  opcionesParaRegistrarTarjeta,
} from '@/server/consultas/catalogos-de-adquisicion';
import { estadosDeTarjetaParaElegir, etiquetasDeEstados } from '@/server/consultas/estados';
import { db } from '@/server/db';
import { ErrorSinPermiso, type ResultadoDeAccion } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';
import { crearEstructuraBase } from '@/server/servicios/unidades';

import { desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Registro individual de tarjetas y sus catálogos: proveedores, orígenes de adquisición,
 * imputaciones presupuestarias y cuentas contables (T2.1: C.1, C.3 a C.7). Las acciones corren con
 * el cliente de acciones y la bitácora reales. El reloj queda fijo el 07-12-2026 a mediodía en Chile.
 */

const T0 = new Date('2026-12-07T15:00:00.000Z');
const HOY = '2026-12-07';
const TODO_EL_PAIS = ['/nac/'];
const BIOBIO = ['/nac/r08/'];
const SIN_PERMISO = { tipo: 'SIN_PERMISO', mensaje: 'No tiene permiso para esta acción.' };
const NO_ENCONTRADO = { tipo: 'NO_ENCONTRADO', mensaje: 'No encontramos lo que busca.' };
const REPETIDA =
  'Ya existe una tarjeta con el identificador GC-0001. Revise el número: no se aceptan repetidos, aunque cambien las mayúsculas o los espacios.';

const ACCIONES_DE_ADMINISTRACION = Object.keys(
  accionesDeCatalogosDeAdquisicion,
) as (keyof typeof accionesDeCatalogosDeAdquisicion)[];

type Persona = { id: string; nombre: string };

let administracion: Persona;
let gestion: Persona;
let encargado: Persona;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  await limpiarBase();
  await db.$transaction((tx) => crearEstructuraBase(tx));
  administracion = await persona('Administración de prueba', 'administracion@ejemplo.cl');
  gestion = await persona('Gestión nacional de prueba', 'gestion@ejemplo.cl');
  encargado = await persona('Encargado del Biobío', 'encargado@ejemplo.cl');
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

/** Administra los catálogos de adquisición en todo el país. */
function administrador(): ContextoDeUsuario {
  return contexto(administracion, ['admin.catalogos']);
}

/** Registra tarjetas en todo el país, como «Gestión nacional». */
function registradorNacional(): ContextoDeUsuario {
  return contexto(gestion, ['tarjetas.ver', 'tarjetas.crear']);
}

/** Registra tarjetas solo en el Biobío, como un encargado regional. */
function registradorDelBiobio(): ContextoDeUsuario {
  return contexto(encargado, ['tarjetas.ver', 'tarjetas.crear'], BIOBIO);
}

/** Las acciones ejecutadas como `usuario`, con la bitácora de la aplicación. */
function accionesComo(usuario: ContextoDeUsuario) {
  const definirAccion = crearClienteDeAcciones({
    obtenerSesion: () => Promise.resolve(usuario),
    obtenerOrigen: () =>
      Promise.resolve({ ip: '203.0.113.7', agenteUsuario: 'Navegador de prueba' }),
    bitacora: bitacoraDeLaAplicacion,
    enTransaccion: transaccionDeLaAplicacion,
    registro: crearRegistro({ nivel: 'silent' }),
    exigirLimite: () => Promise.resolve(),
  });
  const catalogos = accionesDeCatalogosDeAdquisicion;
  return {
    registrarTarjeta: definirAccion(accionesDeTarjetas.registrarTarjeta),
    crearProveedorDesdeElRegistro: definirAccion(accionesDeTarjetas.crearProveedor),
    crearOrigenDesdeElRegistro: definirAccion(accionesDeTarjetas.crearOrigen),
    crearProveedor: definirAccion(catalogos.crearProveedor),
    editarProveedor: definirAccion(catalogos.editarProveedor),
    cambiarEstadoDeProveedor: definirAccion(catalogos.cambiarEstadoDeProveedor),
    crearOrigen: definirAccion(catalogos.crearOrigen),
    editarOrigen: definirAccion(catalogos.editarOrigen),
    cambiarEstadoDeOrigen: definirAccion(catalogos.cambiarEstadoDeOrigen),
    crearImputacion: definirAccion(catalogos.crearImputacion),
    editarImputacion: definirAccion(catalogos.editarImputacion),
    cambiarEstadoDeImputacion: definirAccion(catalogos.cambiarEstadoDeImputacion),
    crearCuenta: definirAccion(catalogos.crearCuenta),
    editarCuenta: definirAccion(catalogos.editarCuenta),
    cambiarEstadoDeCuenta: definirAccion(catalogos.cambiarEstadoDeCuenta),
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

function unidad(codigo: string) {
  return db.unidadOrganizacional.findUniqueOrThrow({ where: { codigo } });
}

/** Eventos de la bitácora de un registro, del más antiguo al más reciente. */
function eventosDe(entidadTipo: string, entidadId: string) {
  return db.eventoAuditoria.findMany({ where: { entidadTipo, entidadId }, orderBy: { id: 'asc' } });
}

function historial(busqueda: ParametrosDeBusqueda = {}) {
  return leerParametrosDeListado(busqueda, LISTADO_DEL_HISTORIAL);
}

type Catalogos = { proveedorId: string; origenId: string; imputacionId: string; cuentaId: string };

/** Un valor activo de cada catálogo, creado por la administración. */
async function crearCatalogos(): Promise<Catalogos> {
  const acciones = accionesComo(administrador());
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

/** Una tarjeta nueva, como la envía el formulario. */
function tarjeta(
  catalogos: Catalogos,
  unidadCustodiaId: string,
  cambios: Record<string, unknown> = {},
) {
  return {
    identificador: 'GC-0001',
    proveedorId: catalogos.proveedorId,
    origenId: catalogos.origenId,
    montoInicial: '50.000',
    imputacionId: catalogos.imputacionId,
    cuentaContableId: catalogos.cuentaId,
    fechaAdquisicion: '2026-12-01',
    fechaVencimiento: '2027-12-31',
    unidadCustodiaId,
    ...cambios,
  };
}

describe('C.1 C.7 registro individual', () => {
  test('C.1 registra una tarjeta con todos sus datos: queda Disponible, en custodia de la unidad elegida y en la bitácora', async () => {
    const catalogos = await crearCatalogos();
    const biobio = await unidad('R08');

    const registrada = datos(
      await accionesComo(registradorNacional()).registrarTarjeta(tarjeta(catalogos, biobio.id)),
    );

    expect(registrada.identificador).toBe('GC-0001');
    expect(await db.tarjeta.findUniqueOrThrow({ where: { id: registrada.id } })).toMatchObject({
      identificador: 'GC-0001',
      proveedorId: catalogos.proveedorId,
      origenId: catalogos.origenId,
      montoInicial: 50000,
      imputacionId: catalogos.imputacionId,
      cuentaContableId: catalogos.cuentaId,
      fechaAdquisicion: new Date('2026-12-01T00:00:00.000Z'),
      fechaVencimiento: new Date('2027-12-31T00:00:00.000Z'),
      estado: 'DISPONIBLE',
      unidadCustodiaId: biobio.id,
      creadoPorId: gestion.id,
      version: 0,
    });
    const [evento] = await eventosDe('Tarjeta', registrada.id);
    expect(evento).toMatchObject({
      modulo: 'tarjetas',
      accion: 'REGISTRAR',
      resultado: 'OK',
      usuarioId: gestion.id,
      entidadFolio: 'GC-0001',
      descripcion: 'Registró la tarjeta GC-0001',
      datosDespues: {
        identificador: 'GC-0001',
        proveedor: 'SurCard · 76.123.456-0',
        origen: 'Orden de compra 4512-118-SE26',
        tipoDeOrigen: 'Orden de compra',
        montoInicial: 50000,
        imputacion: '24.01.004',
        cuentaContable: '5310101',
        fechaAdquisicion: '2026-12-01',
        fechaVencimiento: '2027-12-31',
        estado: 'Disponible',
        unidadCustodia: `R08 · ${biobio.nombre}`,
      },
    });
  });

  test('C.7 rechaza un identificador repetido aunque cambien mayúsculas o espacios', async () => {
    const catalogos = await crearCatalogos();
    const biobio = await unidad('R08');
    const acciones = accionesComo(registradorNacional());
    datos(await acciones.registrarTarjeta(tarjeta(catalogos, biobio.id)));

    for (const repetido of ['GC-0001', ' gc-00 01 ', 'Gc - 0001']) {
      expect(
        rechazo(
          await acciones.registrarTarjeta(
            tarjeta(catalogos, biobio.id, { identificador: repetido }),
          ),
        ),
        repetido,
      ).toMatchObject({ tipo: 'VALIDACION', campos: { identificador: [REPETIDA] } });
    }
    expect(await db.tarjeta.count()).toBe(1);

    // La base tampoco guarda un identificador sin normalizar: así no hay dos que difieran solo en
    // mayúsculas o espacios, aunque alguien escriba sin pasar por la plataforma.
    await expect(
      db.tarjeta.create({
        data: {
          ...(await db.tarjeta.findFirstOrThrow({
            select: {
              proveedorId: true,
              origenId: true,
              imputacionId: true,
              cuentaContableId: true,
              unidadCustodiaId: true,
            },
          })),
          identificador: 'gc-0001',
          montoInicial: 50000,
          fechaAdquisicion: new Date('2026-12-01T00:00:00.000Z'),
          estado: 'DISPONIBLE',
        },
      }),
    ).rejects.toThrow(/tarjeta_identificador_formato/);
  });

  test('C.7 nunca guarda la clave, el PIN ni el código de canje: la tabla no tiene dónde y la acción los descarta', async () => {
    const columnas = await db.$queryRaw<{ column_name: string }[]>`
      SELECT column_name FROM information_schema.columns WHERE table_name = 'tarjeta'`;
    expect(columnas.length).toBeGreaterThan(0);
    expect(
      columnas
        .map(({ column_name: columna }) => columna)
        .filter((columna) => /clave|pin|canje|password|secret/i.test(columna)),
    ).toEqual([]);

    const catalogos = await crearCatalogos();
    const biobio = await unidad('R08');
    const { id } = datos(
      await accionesComo(registradorNacional()).registrarTarjeta(
        tarjeta(catalogos, biobio.id, {
          clave: '1234-5678',
          pin: '4321',
          codigoDeCanje: 'CANJE-9999',
        }),
      ),
    );
    // El número de cada evento es un entero grande: se escribe como texto.
    const guardado = JSON.stringify(
      [await db.tarjeta.findUniqueOrThrow({ where: { id } }), await eventosDe('Tarjeta', id)],
      (_clave, valor: unknown) => (typeof valor === 'bigint' ? valor.toString() : valor),
    );
    for (const secreto of ['1234-5678', '4321', 'CANJE-9999']) {
      expect(guardado).not.toContain(secreto);
    }
  });

  test('C.5 exige un monto asignado entero, en pesos y mayor que cero', async () => {
    const catalogos = await crearCatalogos();
    const biobio = await unidad('R08');
    const acciones = accionesComo(registradorNacional());
    const rechazos = {
      '': 'Ingrese el monto asignado.',
      '0': 'El monto debe ser mayor que cero.',
      '-5000': 'Escriba el monto en pesos, sin decimales: por ejemplo 50000 o 50.000.',
      '12.500,50': 'Escriba el monto en pesos, sin decimales: por ejemplo 50000 o 50.000.',
    };
    for (const [monto, mensaje] of Object.entries(rechazos)) {
      expect(
        rechazo(
          await acciones.registrarTarjeta(tarjeta(catalogos, biobio.id, { montoInicial: monto })),
        ),
        monto,
      ).toMatchObject({ tipo: 'VALIDACION', campos: { montoInicial: [mensaje] } });
    }

    const { id } = datos(
      await acciones.registrarTarjeta(tarjeta(catalogos, biobio.id, { montoInicial: '$75.000' })),
    );
    expect((await db.tarjeta.findUniqueOrThrow({ where: { id } })).montoInicial).toBe(75000);
    // La base tampoco acepta un monto que no sea mayor que cero.
    await expect(db.tarjeta.update({ where: { id }, data: { montoInicial: 0 } })).rejects.toThrow(
      /tarjeta_monto_inicial_positivo/,
    );
  });

  test('C.1 revisa las fechas contra el día de hoy en Chile: no registra una tarjeta adquirida en el futuro ni una vencida', async () => {
    const catalogos = await crearCatalogos();
    const biobio = await unidad('R08');
    const acciones = accionesComo(registradorNacional());

    expect(
      rechazo(
        await acciones.registrarTarjeta(
          tarjeta(catalogos, biobio.id, { fechaAdquisicion: '2026-12-08', fechaVencimiento: '' }),
        ),
      ),
    ).toMatchObject({
      campos: { fechaAdquisicion: ['La fecha de adquisición no puede ser posterior a hoy.'] },
    });
    expect(
      rechazo(
        await acciones.registrarTarjeta(
          tarjeta(catalogos, biobio.id, { fechaVencimiento: '2026-12-06' }),
        ),
      ),
    ).toMatchObject({
      campos: {
        fechaVencimiento: [
          'La tarjeta ya venció: revise la fecha de vencimiento. Una tarjeta vencida no se registra.',
        ],
      },
    });
    expect(
      rechazo(
        await acciones.registrarTarjeta(
          tarjeta(catalogos, biobio.id, {
            fechaAdquisicion: '2026-12-05',
            fechaVencimiento: '2026-12-04',
          }),
        ),
      ),
    ).toMatchObject({
      campos: {
        fechaVencimiento: ['La fecha de vencimiento no puede ser anterior a la de adquisición.'],
      },
    });

    // Adquirida hoy, sin vencimiento: se registra.
    const { id } = datos(
      await acciones.registrarTarjeta(
        tarjeta(catalogos, biobio.id, { fechaAdquisicion: HOY, fechaVencimiento: '' }),
      ),
    );
    expect(await db.tarjeta.findUniqueOrThrow({ where: { id } })).toMatchObject({
      fechaAdquisicion: new Date(`${HOY}T00:00:00.000Z`),
      fechaVencimiento: null,
    });
  });
});

describe('C.3 C.4 C.6 catálogos de la tarjeta', () => {
  test('C.4 C.6 rechaza un proveedor, un origen, una imputación o una cuenta desactivados, deja de ofrecerlos y las tarjetas que ya los usan los conservan', async () => {
    const catalogos = await crearCatalogos();
    const biobio = await unidad('R08');
    const registro = accionesComo(registradorNacional());
    const anterior = datos(await registro.registrarTarjeta(tarjeta(catalogos, biobio.id)));

    const administracionDeCatalogos = accionesComo(administrador());
    const desactivar = { version: 0, activo: false };
    datos(
      await administracionDeCatalogos.cambiarEstadoDeProveedor({
        id: catalogos.proveedorId,
        ...desactivar,
      }),
    );
    datos(
      await administracionDeCatalogos.cambiarEstadoDeOrigen({
        id: catalogos.origenId,
        ...desactivar,
      }),
    );
    datos(
      await administracionDeCatalogos.cambiarEstadoDeImputacion({
        id: catalogos.imputacionId,
        ...desactivar,
      }),
    );
    datos(
      await administracionDeCatalogos.cambiarEstadoDeCuenta({
        id: catalogos.cuentaId,
        ...desactivar,
      }),
    );

    expect(
      rechazo(
        await registro.registrarTarjeta(
          tarjeta(catalogos, biobio.id, { identificador: 'GC-0002' }),
        ),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        proveedorId: ['El proveedor está desactivado. Elija otro.'],
        origenId: ['El origen de la adquisición está desactivado. Elija otro.'],
        imputacionId: ['La imputación presupuestaria está desactivada. Elija otra.'],
        cuentaContableId: ['La cuenta contable está desactivada. Elija otra.'],
      },
    });
    expect(await opcionesParaRegistrarTarjeta(registradorNacional())).toMatchObject({
      proveedores: [],
      origenes: [],
      imputaciones: [],
      cuentas: [],
    });
    // La tarjeta registrada antes conserva sus valores.
    expect(await db.tarjeta.findUniqueOrThrow({ where: { id: anterior.id } })).toMatchObject({
      proveedorId: catalogos.proveedorId,
      origenId: catalogos.origenId,
      imputacionId: catalogos.imputacionId,
      cuentaContableId: catalogos.cuentaId,
    });

    // Al reactivarlos, se ofrecen y se aceptan de nuevo.
    const reactivar = { version: 1, activo: true };
    datos(
      await administracionDeCatalogos.cambiarEstadoDeProveedor({
        id: catalogos.proveedorId,
        ...reactivar,
      }),
    );
    datos(
      await administracionDeCatalogos.cambiarEstadoDeOrigen({
        id: catalogos.origenId,
        ...reactivar,
      }),
    );
    datos(
      await administracionDeCatalogos.cambiarEstadoDeImputacion({
        id: catalogos.imputacionId,
        ...reactivar,
      }),
    );
    datos(
      await administracionDeCatalogos.cambiarEstadoDeCuenta({
        id: catalogos.cuentaId,
        ...reactivar,
      }),
    );
    expect(await opcionesParaRegistrarTarjeta(registradorNacional())).toMatchObject({
      proveedores: [{ valor: catalogos.proveedorId, etiqueta: 'SurCard · 76.123.456-0' }],
      origenes: [{ valor: catalogos.origenId, etiqueta: 'Orden de compra 4512-118-SE26' }],
      imputaciones: [
        {
          valor: catalogos.imputacionId,
          etiqueta: '24.01.004 · Programa de apoyo a residencias (24-01-004)',
        },
      ],
      cuentas: [{ valor: catalogos.cuentaId, etiqueta: '5310101 · Gastos en bienes de consumo' }],
    });
    datos(
      await registro.registrarTarjeta(tarjeta(catalogos, biobio.id, { identificador: 'GC-0002' })),
    );
  });

  test('C.4 crea un proveedor desde el registro, con su RUT comprobado y sin repetirlo', async () => {
    const registro = accionesComo(registradorDelBiobio());

    expect(
      rechazo(
        await registro.crearProveedorDesdeElRegistro({
          rut: '76.123.456-1',
          razonSocial: 'Tarjetas del Sur SpA',
          nombreFantasia: '',
        }),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { rut: ['El RUT no es válido: revise el número y el dígito verificador.'] },
    });

    // Los proveedores valen para toda la institución: un encargado regional también los crea.
    const { id } = datos(
      await registro.crearProveedorDesdeElRegistro({
        rut: '76.123.456-0',
        razonSocial: ' Tarjetas del Sur SpA ',
        nombreFantasia: '',
      }),
    );
    expect(await db.proveedor.findUniqueOrThrow({ where: { id } })).toMatchObject({
      rut: '76123456-0',
      razonSocial: 'Tarjetas del Sur SpA',
      nombreFantasia: null,
      activo: true,
      creadoPorId: encargado.id,
    });
    expect(await eventosDe('Proveedor', id)).toEqual([
      expect.objectContaining({
        modulo: 'catalogos',
        accion: 'CREAR',
        usuarioId: encargado.id,
        entidadFolio: '76.123.456-0',
        descripcion: 'Creó el proveedor «Tarjetas del Sur SpA» (76.123.456-0)',
      }),
    ]);

    expect(
      rechazo(
        await registro.crearProveedorDesdeElRegistro({
          rut: '761234560',
          razonSocial: 'Otra razón social',
          nombreFantasia: '',
        }),
      ),
    ).toMatchObject({ campos: { rut: ['Ya existe un proveedor con este RUT.'] } });

    // Si el repetido está desactivado, el mensaje dice que se puede reactivar.
    datos(
      await accionesComo(administrador()).cambiarEstadoDeProveedor({
        id,
        version: 0,
        activo: false,
      }),
    );
    expect(
      rechazo(
        await registro.crearProveedorDesdeElRegistro({
          rut: '76123456-0',
          razonSocial: 'Otra razón social',
          nombreFantasia: '',
        }),
      ),
    ).toMatchObject({
      campos: {
        rut: [
          'Ya existe un proveedor con este RUT. Está desactivado: se puede reactivar en Administración, Catálogos.',
        ],
      },
    });
  });

  test('C.3 asocia la tarjeta a un convenio creado en el momento desde el registro', async () => {
    const catalogos = await crearCatalogos();
    const biobio = await unidad('R08');
    const registro = accionesComo(registradorDelBiobio());
    const convenio = {
      tipo: 'CONVENIO',
      numero: ' conv 2026-15 ',
      descripcion: '',
      fecha: '',
      proveedorId: '',
      montoTotal: '',
    };

    const { id: origenId } = datos(await registro.crearOrigenDesdeElRegistro(convenio));
    expect(await db.origenAdquisicion.findUniqueOrThrow({ where: { id: origenId } })).toMatchObject(
      {
        tipo: 'CONVENIO',
        numero: 'CONV2026-15',
        descripcion: null,
        fecha: null,
        proveedorId: null,
        montoTotal: null,
        activo: true,
      },
    );
    expect(await eventosDe('OrigenAdquisicion', origenId)).toEqual([
      expect.objectContaining({
        modulo: 'catalogos',
        accion: 'CREAR',
        descripcion: 'Creó el origen de adquisición «Convenio CONV2026-15»',
      }),
    ]);

    const { id } = datos(
      await registro.registrarTarjeta(tarjeta(catalogos, biobio.id, { origenId })),
    );
    expect((await db.tarjeta.findUniqueOrThrow({ where: { id } })).origenId).toBe(origenId);

    // El tipo y el número no se repiten, aunque cambien mayúsculas o espacios. El mismo número sí
    // puede ser de otro tipo.
    expect(
      rechazo(await registro.crearOrigenDesdeElRegistro({ ...convenio, numero: 'CONV 2026-15' })),
    ).toMatchObject({ campos: { numero: ['Ya existe un origen de este tipo con este número.'] } });
    datos(await registro.crearOrigenDesdeElRegistro({ ...convenio, tipo: 'PROYECTO' }));

    // Un proveedor desactivado no se asocia a un origen nuevo.
    datos(
      await accionesComo(administrador()).cambiarEstadoDeProveedor({
        id: catalogos.proveedorId,
        version: 0,
        activo: false,
      }),
    );
    expect(
      rechazo(
        await registro.crearOrigenDesdeElRegistro({
          ...convenio,
          numero: 'CONV-2026-16',
          proveedorId: catalogos.proveedorId,
        }),
      ),
    ).toMatchObject({ campos: { proveedorId: ['El proveedor está desactivado. Elija otro.'] } });
  });

  test('C.3 C.4 C.6 la administración edita los catálogos con control de versión, y cada cambio queda en el historial de su ficha', async () => {
    const catalogos = await crearCatalogos();
    const acciones = accionesComo(administrador());

    // Proveedor: solo los campos que cambiaron quedan en la bitácora.
    datos(
      await acciones.editarProveedor({
        id: catalogos.proveedorId,
        version: 0,
        rut: '76123456-0',
        razonSocial: 'Tarjetas del Sur Limitada',
        nombreFantasia: 'SurCard',
      }),
    );
    expect(
      rechazo(
        await acciones.editarProveedor({
          id: catalogos.proveedorId,
          version: 0,
          rut: '76123456-0',
          razonSocial: 'Otro nombre',
          nombreFantasia: '',
        }),
      ).tipo,
    ).toBe('CONFLICTO');
    expect(await eventosDe('Proveedor', catalogos.proveedorId)).toEqual([
      expect.objectContaining({ accion: 'CREAR' }),
      expect.objectContaining({
        accion: 'EDITAR',
        descripcion: 'Editó el proveedor «Tarjetas del Sur Limitada» (76.123.456-0)',
        datosAntes: { razonSocial: 'Tarjetas del Sur SpA' },
        datosDespues: { razonSocial: 'Tarjetas del Sur Limitada' },
      }),
    ]);
    expect(
      (await historialDeProveedor(administrador(), catalogos.proveedorId, historial()))?.filas.map(
        (fila) => fila.descripcion,
      ),
    ).toEqual([
      'Editó el proveedor «Tarjetas del Sur Limitada» (76.123.456-0)',
      'Creó el proveedor «Tarjetas del Sur SpA» (76.123.456-0)',
    ]);
    expect(await obtenerProveedor(administrador(), catalogos.proveedorId)).toMatchObject({
      razonSocial: 'Tarjetas del Sur Limitada',
      version: 1,
      creadoPor: 'Administración de prueba',
      tarjetas: 0,
    });

    // Origen: se le quita el proveedor y cambia el número.
    datos(
      await acciones.editarOrigen({
        id: catalogos.origenId,
        version: 0,
        tipo: 'ORDEN_COMPRA',
        numero: '4512-119-se26',
        descripcion: '',
        fecha: '2026-11-20',
        proveedorId: '',
        montoTotal: '15.000.000',
      }),
    );
    expect(await obtenerOrigen(administrador(), catalogos.origenId)).toMatchObject({
      numero: '4512-119-SE26',
      descripcion: null,
      proveedor: null,
      montoTotal: 15000000,
      version: 1,
    });
    expect(
      (await historialDeOrigen(administrador(), catalogos.origenId, historial()))?.filas[0],
    ).toMatchObject({
      descripcion: 'Editó el origen de adquisición «Orden de compra 4512-119-SE26»',
    });

    // Imputación y cuenta: cambia el código, y el nuevo tampoco se repite.
    datos(
      await acciones.editarImputacion({
        id: catalogos.imputacionId,
        version: 0,
        codigo: '24.01.005',
        subtitulo: '24',
        item: '01',
        asignacion: '005',
        denominacion: 'Programa de apoyo a residencias',
      }),
    );
    expect(await obtenerImputacion(administrador(), catalogos.imputacionId)).toMatchObject({
      codigo: '24.01.005',
      asignacion: '005',
    });
    expect(
      (await historialDeImputacion(administrador(), catalogos.imputacionId, historial()))?.total,
    ).toBe(2);
    const { id: otraCuenta } = datos(
      await acciones.crearCuenta({ codigo: '5310102', nombre: 'Gastos en servicios' }),
    );
    expect(
      rechazo(
        await acciones.editarCuenta({
          id: otraCuenta,
          version: 0,
          codigo: '5310101',
          nombre: 'Gastos en servicios',
        }),
      ),
    ).toMatchObject({ campos: { codigo: ['Ya existe una cuenta contable con este código.'] } });
    datos(
      await acciones.cambiarEstadoDeCuenta({ id: catalogos.cuentaId, version: 0, activo: false }),
    );
    expect(await obtenerCuenta(administrador(), catalogos.cuentaId)).toMatchObject({
      activa: false,
    });
    expect(
      (await historialDeCuenta(administrador(), catalogos.cuentaId, historial()))?.filas.map(
        (fila) => fila.descripcion,
      ),
    ).toEqual([
      'Desactivó la cuenta contable «Gastos en bienes de consumo» (5310101)',
      'Creó la cuenta contable «Gastos en bienes de consumo» (5310101)',
    ]);

    // La lista de catálogos cuenta los valores activos de cada uno.
    expect(
      (await listarCatalogosDeAdquisicion(administrador())).map(({ clave, activos, total }) => [
        clave,
        activos,
        total,
      ]),
    ).toEqual([
      ['proveedores', 1, 1],
      ['origenes', 1, 1],
      ['imputaciones', 1, 1],
      ['cuentas-contables', 1, 2],
    ]);
  });

  test('C.3 C.4 C.6 los listados buscan, filtran y paginan en el servidor', async () => {
    const catalogos = await crearCatalogos();
    const acciones = accionesComo(administrador());
    datos(
      await acciones.crearProveedor({
        rut: '12.345.678-5',
        razonSocial: 'Regalos Australes SpA',
        nombreFantasia: '',
      }),
    );
    datos(
      await acciones.crearOrigen({
        tipo: 'PROYECTO',
        numero: 'P-2026-03',
        descripcion: 'Proyecto de verano',
        fecha: '',
        proveedorId: '',
        montoTotal: '',
      }),
    );
    datos(
      await acciones.cambiarEstadoDeProveedor({
        id: catalogos.proveedorId,
        version: 0,
        activo: false,
      }),
    );

    const proveedores = (busqueda: ParametrosDeBusqueda) =>
      listarProveedores(administrador(), leerParametrosDeListado(busqueda, LISTADO_DE_PROVEEDORES));
    expect((await proveedores({ q: '76.123.456' })).filas.map((fila) => fila.razonSocial)).toEqual([
      'Tarjetas del Sur SpA',
    ]);
    expect((await proveedores({ q: 'surcard' })).total).toBe(1);
    expect((await proveedores({ estado: 'activos' })).filas.map((fila) => fila.rut)).toEqual([
      '12345678-5',
    ]);

    const origenes = (busqueda: ParametrosDeBusqueda) =>
      listarOrigenes(administrador(), leerParametrosDeListado(busqueda, LISTADO_DE_ORIGENES));
    expect((await origenes({ tipo: 'PROYECTO' })).filas.map((fila) => fila.numero)).toEqual([
      'P-2026-03',
    ]);
    expect((await origenes({ q: '118-se26' })).filas.map((fila) => fila.numero)).toEqual([
      '4512-118-SE26',
    ]);
    expect((await origenes({ q: 'sur' })).total).toBe(1);

    expect(
      (
        await listarImputaciones(
          administrador(),
          leerParametrosDeListado({ q: 'residencias' }, LISTADO_DE_IMPUTACIONES),
        )
      ).total,
    ).toBe(1);
    expect(
      (
        await listarCuentas(
          administrador(),
          leerParametrosDeListado({ estado: 'desactivadas' }, LISTADO_DE_CUENTAS),
        )
      ).total,
    ).toBe(0);

    // Con 12 cuentas y 10 por página, la segunda página trae las dos últimas por código.
    for (let numero = 2; numero <= 12; numero += 1) {
      datos(
        await acciones.crearCuenta({
          codigo: `53101${String(numero).padStart(2, '0')}`,
          nombre: `Cuenta de prueba ${numero}`,
        }),
      );
    }
    const segunda = await listarCuentas(
      administrador(),
      leerParametrosDeListado({ tamano: '10', pagina: '2' }, LISTADO_DE_CUENTAS),
    );
    expect(segunda.total).toBe(12);
    expect(segunda.filas.map((fila) => fila.codigo)).toEqual(['5310111', '5310112']);
  });
});

describe('C.1 C.3 C.4 C.6 permiso y alcance', () => {
  test('C.1 sin el permiso para registrar tarjetas, el registro y la creación en el momento se rechazan', async () => {
    const catalogos = await crearCatalogos();
    const biobio = await unidad('R08');
    const consulta = contexto(gestion, ['tarjetas.ver']);
    const acciones = accionesComo(consulta);

    expect(rechazo(await acciones.registrarTarjeta(tarjeta(catalogos, biobio.id)))).toMatchObject(
      SIN_PERMISO,
    );
    expect(
      rechazo(
        await acciones.crearProveedorDesdeElRegistro({
          rut: '12.345.678-5',
          razonSocial: 'Regalos Australes SpA',
          nombreFantasia: '',
        }),
      ),
    ).toMatchObject(SIN_PERMISO);
    expect(
      rechazo(
        await acciones.crearOrigenDesdeElRegistro({
          tipo: 'CONVENIO',
          numero: 'CONV-1',
          descripcion: '',
          fecha: '',
          proveedorId: '',
          montoTotal: '',
        }),
      ),
    ).toMatchObject(SIN_PERMISO);
    await expect(opcionesParaRegistrarTarjeta(consulta)).rejects.toBeInstanceOf(ErrorSinPermiso);
    expect(await db.tarjeta.count()).toBe(0);
  });

  test('C.1 fuera de su alcance, registrar en una unidad de otra región responde «no encontrado», y solo se ofrecen las unidades activas de su alcance', async () => {
    const catalogos = await crearCatalogos();
    const valparaiso = await unidad('R05');
    const acciones = accionesComo(registradorDelBiobio());

    expect(
      rechazo(await acciones.registrarTarjeta(tarjeta(catalogos, valparaiso.id))),
    ).toMatchObject(NO_ENCONTRADO);
    expect(await db.tarjeta.count()).toBe(0);
    expect(
      (await opcionesParaRegistrarTarjeta(registradorDelBiobio())).unidades.map(
        (opcion) => opcion.etiqueta,
      ),
    ).toEqual([`R08 · ${(await unidad('R08')).nombre}`]);

    // En su alcance, una unidad desactivada tampoco recibe tarjetas.
    const araucania = await unidad('R09');
    await db.unidadOrganizacional.update({ where: { id: araucania.id }, data: { activa: false } });
    expect(
      rechazo(
        await accionesComo(registradorNacional()).registrarTarjeta(
          tarjeta(catalogos, araucania.id),
        ),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { unidadCustodiaId: ['La unidad está desactivada. Elija una unidad activa.'] },
    });
    expect(
      (await opcionesParaRegistrarTarjeta(registradorNacional())).unidades.map(
        (opcion) => opcion.valor,
      ),
    ).not.toContain(araucania.id);
  });

  test('C.3 C.4 C.6 administrar los catálogos exige admin.catalogos con alcance nacional: sin él, o solo en una región, se rechaza y no se ve nada', async () => {
    const catalogos = await crearCatalogos();
    const sinPermiso = accionesComo(registradorNacional());
    const regional = contexto(administracion, ['admin.catalogos'], BIOBIO);
    const deUnaRegion = accionesComo(regional);
    const entradas: Record<(typeof ACCIONES_DE_ADMINISTRACION)[number], unknown> = {
      crearProveedor: {
        rut: '12.345.678-5',
        razonSocial: 'Regalos Australes SpA',
        nombreFantasia: '',
      },
      editarProveedor: {
        id: catalogos.proveedorId,
        version: 0,
        rut: '76.123.456-0',
        razonSocial: 'Otro nombre',
        nombreFantasia: '',
      },
      cambiarEstadoDeProveedor: { id: catalogos.proveedorId, version: 0, activo: false },
      crearOrigen: {
        tipo: 'CONVENIO',
        numero: 'CONV-1',
        descripcion: '',
        fecha: '',
        proveedorId: '',
        montoTotal: '',
      },
      editarOrigen: {
        id: catalogos.origenId,
        version: 0,
        tipo: 'CONVENIO',
        numero: 'CONV-2',
        descripcion: '',
        fecha: '',
        proveedorId: '',
        montoTotal: '',
      },
      cambiarEstadoDeOrigen: { id: catalogos.origenId, version: 0, activo: false },
      crearImputacion: {
        codigo: '22.01.001',
        subtitulo: '22',
        item: '01',
        asignacion: '001',
        denominacion: 'Alimentos y bebidas',
      },
      editarImputacion: {
        id: catalogos.imputacionId,
        version: 0,
        codigo: '22.01.002',
        subtitulo: '22',
        item: '01',
        asignacion: '002',
        denominacion: 'Vestuario',
      },
      cambiarEstadoDeImputacion: { id: catalogos.imputacionId, version: 0, activo: false },
      crearCuenta: { codigo: '5310102', nombre: 'Gastos en servicios' },
      editarCuenta: { id: catalogos.cuentaId, version: 0, codigo: '5310103', nombre: 'Otra' },
      cambiarEstadoDeCuenta: { id: catalogos.cuentaId, version: 0, activo: false },
    };

    for (const accion of ACCIONES_DE_ADMINISTRACION) {
      expect(rechazo(await sinPermiso[accion](entradas[accion])), accion).toMatchObject(
        SIN_PERMISO,
      );
      expect(rechazo(await deUnaRegion[accion](entradas[accion])), accion).toMatchObject(
        SIN_PERMISO,
      );
    }
    expect(await db.proveedor.count()).toBe(1);
    expect(
      await db.origenAdquisicion.findUniqueOrThrow({ where: { id: catalogos.origenId } }),
    ).toMatchObject({
      numero: '4512-118-SE26',
      activo: true,
      version: 0,
    });

    // Las consultas de la administración tampoco muestran nada.
    for (const usuario of [registradorNacional(), regional]) {
      expect(await listarCatalogosDeAdquisicion(usuario)).toEqual([]);
      expect(
        await listarProveedores(usuario, leerParametrosDeListado({}, LISTADO_DE_PROVEEDORES)),
      ).toEqual({ filas: [], total: 0 });
      expect(
        await listarOrigenes(usuario, leerParametrosDeListado({}, LISTADO_DE_ORIGENES)),
      ).toEqual({ filas: [], total: 0 });
      expect(
        await listarImputaciones(usuario, leerParametrosDeListado({}, LISTADO_DE_IMPUTACIONES)),
      ).toEqual({ filas: [], total: 0 });
      expect(await listarCuentas(usuario, leerParametrosDeListado({}, LISTADO_DE_CUENTAS))).toEqual(
        {
          filas: [],
          total: 0,
        },
      );
      expect(await obtenerProveedor(usuario, catalogos.proveedorId)).toBeNull();
      expect(await obtenerOrigen(usuario, catalogos.origenId)).toBeNull();
      expect(await obtenerImputacion(usuario, catalogos.imputacionId)).toBeNull();
      expect(await obtenerCuenta(usuario, catalogos.cuentaId)).toBeNull();
      expect(await historialDeProveedor(usuario, catalogos.proveedorId, historial())).toBeNull();
    }
    // Un identificador que no es de un registro tampoco existe.
    expect(await obtenerProveedor(administrador(), 'no-es-un-id')).toBeNull();
  });

  test('L.4 las listas de catálogos y estados para elegir exigen el permiso de la pantalla que las usa', async () => {
    await db.$transaction((tx) => sincronizarConfiguracion(tx));
    const consulta = contexto(gestion, ['tarjetas.ver']);

    await expect(
      opcionesDeCatalogo(consulta, 'tarjetas.cambiar_estado', 'MOTIVO_BLOQUEO'),
    ).rejects.toBeInstanceOf(ErrorSinPermiso);
    await expect(etiquetasDeEstados(consulta, 'tarjetas.crear', 'TARJETA')).rejects.toBeInstanceOf(
      ErrorSinPermiso,
    );
    await expect(estadosDeTarjetaParaElegir(consulta, 'admin.catalogos')).rejects.toBeInstanceOf(
      ErrorSinPermiso,
    );
    await expect(opcionesDeProveedores(consulta, 'tarjetas.crear')).rejects.toBeInstanceOf(
      ErrorSinPermiso,
    );

    // Con el permiso de su pantalla, las listas llegan.
    const bloqueo = contexto(gestion, ['tarjetas.cambiar_estado', 'tarjetas.crear']);
    expect(
      (await opcionesDeCatalogo(bloqueo, 'tarjetas.cambiar_estado', 'MOTIVO_BLOQUEO')).map(
        (opcion) => opcion.etiqueta,
      ),
    ).toEqual(['Extravío', 'Robo', 'Revisión administrativa', 'Otro']);
    expect(
      (await etiquetasDeEstados(bloqueo, 'tarjetas.crear', 'TARJETA')).get('DISPONIBLE'),
    ).toEqual({ etiqueta: 'Disponible', tono: expect.any(String) });
  });
});

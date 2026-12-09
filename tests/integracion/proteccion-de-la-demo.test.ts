import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { ingresar } from '@/server/acceso';
import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
} from '@/server/acciones/cliente';
import { accionesDeCargaDeDocumentos } from '@/server/acciones/definiciones/carga-de-documentos';
import { accionesDeCatalogosDeAdquisicion } from '@/server/acciones/definiciones/catalogos-de-adquisicion';
import { accionesDeTarjetas } from '@/server/acciones/definiciones/tarjetas';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { sincronizarConfiguracion } from '@/server/configuracion/sincronizar';
import { db } from '@/server/db';
import {
  comprobarCuentasDeDemostracion,
  cuentasDeLasVariables,
  ejecutarOrdenDeReinicio,
} from '@/server/demo/reinicio';
import type { ResultadoDeAccion } from '@/server/errores';
import { crearLimitadorDeFallos, LIMITES } from '@/server/limites';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';
import { crearUsuarioSinClave } from '@/server/servicios/usuarios';
import { crearEstructuraBase } from '@/server/servicios/unidades';

import { clienteDueno, desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba, direccionNacional } from './utilidades/usuarios';

/**
 * Protección de la DEMO (T14.2; docs/08-seguridad.md, sección 12, y docs/09-datos-demo.md,
 * «Reinicio diario»): que tras el reinicio cada cuenta de demostración ingrese, el tope diario de
 * subidas y el cierre del reinicio, con la base de pruebas, el almacén y la bitácora reales. El
 * ambiente de la DEMO se simula solo en las pruebas que lo piden: las demás corren en desarrollo.
 */

const ajustes = vi.hoisted(() => ({ entorno: {} as Record<string, unknown> }));

vi.mock('@/server/entorno', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/server/entorno')>();
  return { ...original, entorno: () => ({ ...original.entorno(), ...ajustes.entorno }) };
});

const ejecutar = promisify(execFile);
const CLAVE = 'clave-de-prueba-larga';
/** 10-12-2026 a las 02:00 de Chile: antes del reinicio de las 03:00. */
const ANTES_DEL_REINICIO = new Date('2026-12-10T05:00:00.000Z');
/** 10-12-2026 a las 03:30 de Chile: después del reinicio. */
const DESPUES_DEL_REINICIO = new Date('2026-12-10T06:30:00.000Z');

beforeEach(async () => {
  await limpiarBase();
});

afterEach(() => {
  ajustes.entorno = {};
  vi.useRealTimers();
});

afterAll(async () => {
  await desconectarDueno();
  await db.$disconnect();
});

function contextoDeIngreso(ahora: Date) {
  return {
    cabeceras: new Headers({ 'x-real-ip': '10.0.0.9', 'user-agent': 'Navegador de prueba' }),
    ahora,
    limite: crearLimitadorDeFallos(LIMITES.ingreso, `prueba-${Math.random()}`),
  };
}

describe('BASE cuentas de demostración después del reinicio', () => {
  test(
    'B.5 B.8 tras el reinicio, cada cuenta de demostración que crea la semilla ingresa',
    { timeout: 180_000 },
    async () => {
      // El reinicio arma la base con la semilla y las contraseñas de semilla.env.
      const semilla = {
        SEMILLA_ADMINISTRADOR_CORREO: 'administrador@demo.ejemplo.cl',
        SEMILLA_ADMINISTRADOR_CLAVE: 'clave-de-la-demo-para-la-prueba',
      };
      await ejecutar(
        process.execPath,
        ['node_modules/tsx/dist/cli.mjs', 'prisma/semilla/index.ts'],
        {
          env: { ...process.env, ...semilla, ENTORNO: 'desarrollo' },
          timeout: 150_000,
        },
      );

      const { cuentas, problemas } = cuentasDeLasVariables(semilla);
      expect(problemas).toEqual([]);
      const resultado = await comprobarCuentasDeDemostracion(db, cuentas, ANTES_DEL_REINICIO);
      expect(resultado.problemas).toEqual([]);
      expect(resultado.sinClave).toEqual([]);
      expect(resultado.cuentas).toBeGreaterThan(0);
      expect(resultado.comprobadas).toBe(resultado.cuentas);

      for (const { correo, clave } of cuentas) {
        const { usuarioId } = await ingresar(
          { correo, clave },
          contextoDeIngreso(ANTES_DEL_REINICIO),
        );
        expect(usuarioId, correo).toEqual(expect.any(String));
      }
    },
  );

  test('B.8 la comprobación del reinicio nombra cada cuenta de demostración que no podría ingresar', async () => {
    const demo = (correo: string, extra: { debeCambiarClave?: boolean } = {}) =>
      crearUsuarioDePrueba({
        nombre: 'Cuenta de demostración',
        correo,
        clave: CLAVE,
        esCuentaDemo: true,
        ...extra,
      });
    await demo('apta@demo.ejemplo.cl');
    const { id: inactiva } = await demo('inactiva@demo.ejemplo.cl');
    const { id: bloqueada } = await demo('bloqueada@demo.ejemplo.cl');
    await demo('cambio@demo.ejemplo.cl', { debeCambiarClave: true });
    await demo('otra-clave@demo.ejemplo.cl');
    await demo('sin-par@demo.ejemplo.cl');
    await db.$transaction(async (tx) =>
      crearUsuarioSinClave(tx, {
        nombre: 'Cuenta sin contraseña',
        correo: 'sin-clave@demo.ejemplo.cl',
        unidadPrincipalId: (await direccionNacional(tx)).id,
        esCuentaDemo: true,
      }),
    );
    await crearUsuarioDePrueba({
      nombre: 'Usuario común',
      correo: 'comun@ejemplo.cl',
      clave: CLAVE,
    });
    const dueno = clienteDueno();
    await dueno.user.update({ where: { id: inactiva }, data: { estado: 'INACTIVO' } });
    await dueno.user.update({
      where: { id: bloqueada },
      data: { bloqueadoHasta: new Date(ANTES_DEL_REINICIO.getTime() + 60 * 60_000) },
    });

    const cuentas = [
      { variable: 'APTA', correo: 'Apta@Demo.Ejemplo.cl', clave: CLAVE },
      { variable: 'OTRA_CLAVE', correo: 'otra-clave@demo.ejemplo.cl', clave: 'no-es-la-clave' },
      { variable: 'COMUN', correo: 'comun@ejemplo.cl', clave: CLAVE },
      { variable: 'FANTASMA', correo: 'fantasma@demo.ejemplo.cl', clave: CLAVE },
    ];
    expect(await comprobarCuentasDeDemostracion(db, cuentas, ANTES_DEL_REINICIO)).toEqual({
      cuentas: 7,
      comprobadas: 1,
      sinClave: ['sin-par@demo.ejemplo.cl'],
      problemas: [
        'comun@ejemplo.cl existe, pero no es una cuenta de demostración.',
        'No existe la cuenta fantasma@demo.ejemplo.cl.',
        'bloqueada@demo.ejemplo.cl está bloqueada por intentos fallidos.',
        'cambio@demo.ejemplo.cl debe cambiar su contraseña, y una cuenta de demostración no puede cambiarla.',
        'inactiva@demo.ejemplo.cl está inactivo.',
        'La contraseña de otra-clave@demo.ejemplo.cl no es la de semilla.env.',
        'sin-clave@demo.ejemplo.cl no tiene contraseña.',
      ],
    });

    // Un bloqueo que ya venció no impide ingresar.
    const despues = new Date(ANTES_DEL_REINICIO.getTime() + 2 * 60 * 60_000);
    const { problemas } = await comprobarCuentasDeDemostracion(db, [], despues);
    expect(problemas).not.toContain(
      'bloqueada@demo.ejemplo.cl está bloqueada por intentos fallidos.',
    );
  });
});

describe('BASE archivos subidos en la DEMO', () => {
  const TODO_EL_PAIS = ['/nac/'];
  let tarjetaId: string;
  let tipoBoleta: string;
  let gestion: ContextoDeUsuario;

  function contexto(id: string, permisos: ClaveDePermiso[]): ContextoDeUsuario {
    return {
      id,
      nombre: 'Gestión de prueba',
      rol: 'Rol de prueba',
      permisos: new Set(permisos),
      alcances: new Map(permisos.map((permiso) => [permiso, TODO_EL_PAIS])),
    };
  }

  function accionesComo(usuario: ContextoDeUsuario) {
    const definirAccion = crearClienteDeAcciones({
      obtenerSesion: () => Promise.resolve(usuario),
      obtenerOrigen: () =>
        Promise.resolve({ ip: '203.0.113.9', agenteUsuario: 'Navegador de prueba' }),
      bitacora: bitacoraDeLaAplicacion,
      enTransaccion: transaccionDeLaAplicacion,
      registro: crearRegistro({ nivel: 'silent' }),
      exigirLimite: () => Promise.resolve(),
    });
    return {
      cargar: definirAccion(accionesDeCargaDeDocumentos.cargarDocumento),
      registrarTarjeta: definirAccion(accionesDeTarjetas.registrarTarjeta),
      crearProveedor: definirAccion(accionesDeCatalogosDeAdquisicion.crearProveedor),
      crearOrigen: definirAccion(accionesDeCatalogosDeAdquisicion.crearOrigen),
      crearImputacion: definirAccion(accionesDeCatalogosDeAdquisicion.crearImputacion),
      crearCuenta: definirAccion(accionesDeCatalogosDeAdquisicion.crearCuenta),
    };
  }

  function datos<T>(resultado: ResultadoDeAccion<T>): T {
    if (!resultado.ok) throw new Error(`Acción rechazada: ${JSON.stringify(resultado.error)}`);
    return resultado.datos;
  }

  /** Un PDF de prueba del tamaño pedido, en KB. */
  function pdf(kb: number, nombre = 'boleta.pdf'): File {
    const cabecera = '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n';
    const pie = 'trailer\n<< /Root 1 0 R >>\n%%EOF\n';
    const relleno = `%${'x'.repeat(kb * 1024 - cabecera.length - pie.length - 2)}\n`;
    return new File([cabecera + relleno + pie], nombre, { type: 'application/pdf' });
  }

  async function subir(ahora: Date, kb: number) {
    vi.setSystemTime(ahora);
    return accionesComo(gestion).cargar({
      archivo: pdf(kb),
      vinculo: 'TARJETA',
      vinculoId: tarjetaId,
      tipoDocumentalId: tipoBoleta,
      origen: 'CARGA',
    });
  }

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(ANTES_DEL_REINICIO);
    await db.$transaction(async (tx) => {
      await crearEstructuraBase(tx);
      await sincronizarConfiguracion(tx);
    });
    const { id } = await crearUsuarioDePrueba({
      nombre: 'Gestión de prueba',
      correo: 'gestion@ejemplo.cl',
      clave: CLAVE,
    });
    gestion = contexto(id, [
      'admin.catalogos',
      'tarjetas.ver',
      'tarjetas.crear',
      'documentos.ver',
      'documentos.cargar',
    ]);
    const acciones = accionesComo(gestion);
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
    const { id: cuentaContableId } = datos(
      await acciones.crearCuenta({ codigo: '5310101', nombre: 'Gastos en bienes de consumo' }),
    );
    const r08 = await db.unidadOrganizacional.findUniqueOrThrow({
      where: { codigo: 'R08' },
      select: { id: true },
    });
    ({ id: tarjetaId } = datos(
      await acciones.registrarTarjeta({
        identificador: 'GC-PRUEBA-DEMO-0001',
        proveedorId,
        origenId,
        montoInicial: '50.000',
        imputacionId,
        cuentaContableId,
        fechaAdquisicion: '2026-11-25',
        fechaVencimiento: '2027-12-31',
        unidadCustodiaId: r08.id,
      }),
    ));
    tipoBoleta = (
      await db.itemCatalogo.findFirstOrThrow({
        where: { catalogo: { clave: 'TIPO_DOCUMENTAL' }, codigo: 'BOLETA' },
        select: { id: true },
      })
    ).id;
  });

  test('E.4 en la DEMO, lo subido desde el último reinicio no pasa del tope, que vuelve a contar después de las 03:00', async () => {
    ajustes.entorno = { ENTORNO: 'demo', DEMO_TOPE_SUBIDAS_MB_DIA: 1 };

    datos(await subir(ANTES_DEL_REINICIO, 600));
    const rechazo = await subir(new Date(ANTES_DEL_REINICIO.getTime() + 60_000), 600);
    expect(rechazo).toMatchObject({
      ok: false,
      error: {
        tipo: 'REGLA_DE_NEGOCIO',
        mensaje:
          'La DEMO llegó a su tope diario de archivos subidos (1 MB entre todos los usuarios). Se podrá volver a subir después del reinicio de las 03:00.',
      },
    });
    // Lo rechazado no queda como documento.
    expect(await db.documento.count({ where: { tarjetaId } })).toBe(1);

    // Después de las 03:00, el tope cuenta de nuevo: el reinicio ya borró lo subido antes.
    datos(await subir(DESPUES_DEL_REINICIO, 600));
    const segunda = await subir(new Date(DESPUES_DEL_REINICIO.getTime() + 60_000), 600);
    expect(segunda.ok).toBe(false);

    // Fuera de la DEMO no hay tope.
    ajustes.entorno = { DEMO_TOPE_SUBIDAS_MB_DIA: 1 };
    datos(await subir(new Date(DESPUES_DEL_REINICIO.getTime() + 120_000), 600));
    expect(await db.documento.count({ where: { tarjetaId } })).toBe(3);
  });

  test('BASE el cierre del reinicio borra del almacén lo que la base nueva no usa y queda en la bitácora a nombre de la plataforma', async () => {
    const { id } = datos(await subir(ANTES_DEL_REINICIO, 10));
    const { claveAlmacen } = await db.documento.findUniqueOrThrow({
      where: { id },
      select: { claveAlmacen: true },
    });
    const desde = new Date('2026-12-10T06:00:05.000Z');
    const viejo = new Date('2026-12-09T20:00:00.000Z');

    // Un almacén propio de la prueba, con un archivo de cada clase.
    const carpeta = await mkdtemp(join(tmpdir(), 'reinicio-cierre-'));
    try {
      const archivo = async (ruta: string, fecha: Date) => {
        const completa = join(carpeta, ...ruta.split('/'));
        await mkdir(join(completa, '..'), { recursive: true });
        await writeFile(completa, 'contenido de prueba');
        await utimes(completa, fecha, fecha);
      };
      const huerfano = '2026/12/7c9e6679-7425-40de-944b-e07fc1f90ae7';
      const nuevo = '2026/12/3f2504e0-4f89-41d3-9a0c-0305e82c3301';
      await archivo(claveAlmacen, viejo);
      await archivo(huerfano, viejo);
      await archivo(nuevo, new Date(desde.getTime() + 30_000));
      await archivo('LEEME.txt', viejo);

      const salida: string[] = [];
      const avisos: string[] = [];
      const codigo = await ejecutarOrdenDeReinicio(
        [
          '--',
          'cerrar',
          '--desde',
          desde.toISOString(),
          '--base-anterior',
          'giftcard_anterior_20261210_0300',
          '--minutos',
          '1442',
          '--informes',
          '2',
        ],
        {
          variables: { ENTORNO: 'demo', ALMACEN_PROVEEDOR: 'local', ALMACEN_RUTA_LOCAL: carpeta },
          db,
          ahora: () => new Date('2026-12-10T06:01:00.000Z'),
          escribir: (texto) => salida.push(texto),
          avisar: (texto) => avisos.push(texto),
        },
      );

      expect({ codigo, avisos }).toEqual({ codigo: 0, avisos: [] });
      expect(salida).toEqual([
        'Almacén: 4 archivos revisados, 1 borrado, 1 ajeno sin tocar.',
        'Reinicio registrado en la bitácora.',
      ]);
      const quedan = (await readdir(carpeta, { recursive: true, withFileTypes: true }))
        .filter((entrada) => entrada.isFile())
        .map((entrada) =>
          join(entrada.parentPath, entrada.name)
            .slice(carpeta.length + 1)
            .replaceAll('\\', '/'),
        )
        .sort();
      expect(quedan).toEqual([claveAlmacen, nuevo, 'LEEME.txt'].sort());
    } finally {
      await rm(carpeta, { recursive: true, force: true });
    }

    const evento = await db.eventoAuditoria.findFirstOrThrow({
      where: { accion: 'REINICIAR_DEMO' },
      select: {
        modulo: true,
        usuarioId: true,
        resultado: true,
        descripcion: true,
        datosDespues: true,
      },
    });
    expect(evento).toEqual({
      modulo: 'soporte',
      usuarioId: null,
      resultado: 'OK',
      descripcion:
        'Reinició la DEMO con los datos de la semilla. Se conservaron 1.442 minutos de medición y 2 informes de disponibilidad, y se borró 1 archivo del almacén',
      datosDespues: {
        baseAnterior: 'giftcard_anterior_20261210_0300',
        minutosDeMedicion: 1442,
        informesDeDisponibilidad: 2,
        archivosBorrados: 1,
      },
    });
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { z } from 'zod';

import {
  crearClienteDeAcciones,
  SOBRE_SU_PROPIA_CUENTA,
  transaccionDeLaAplicacion,
  type ContextoDeServicio,
  type ContextoDeUsuario,
  type EventoDeBitacora,
} from '@/server/acciones/cliente';
import { db } from '@/server/db';
import { ErrorDeNegocio, ErrorNoEncontrado, MENSAJE_DE_ERROR_INTERNO } from '@/server/errores';
import { crearLimitador } from '@/server/limites';
import { crearRegistro } from '@/server/registro';

import { clienteDueno, desconectarDueno, limpiarBase } from './utilidades/base';

/** Tabla de esta prueba, creada por el usuario de migraciones como lo haría una migración. */
const TABLA = 'prueba_acciones';
const CODIGO_DE_REFERENCIA = /^[A-HJKMNP-Z2-9]{8}$/;

beforeAll(async () => {
  await clienteDueno().$executeRawUnsafe(
    `CREATE TABLE IF NOT EXISTS ${TABLA} (id bigserial PRIMARY KEY, nombre text NOT NULL)`,
  );
});

beforeEach(async () => {
  await limpiarBase();
});

afterAll(async () => {
  await clienteDueno().$executeRawUnsafe(`DROP TABLE IF EXISTS ${TABLA}`);
  await desconectarDueno();
  await db.$disconnect();
});

/** Permisos que anotan cuándo se consultan, para comprobar el orden de los pasos. */
class PermisosQueAnotan extends Set<string> {
  constructor(
    permisos: string[],
    private readonly orden: string[],
  ) {
    super(permisos);
  }

  override has(permiso: string): boolean {
    this.orden.push('permiso');
    return super.has(permiso);
  }
}

type Servicio = (
  entrada: { nombre: string },
  ctx: ContextoDeServicio,
) => Promise<{ nombre: string }>;

type Opciones = {
  sesion?: 'con-permiso' | 'sin-permiso' | 'sin-sesion';
  servicio?: Servicio;
  bitacoraFalla?: boolean;
  conLimite?: boolean;
  /** La acción no exige un permiso: cualquier usuario la usa sobre su propia cuenta. */
  sobreSuPropiaCuenta?: boolean;
  /** Plazo propio de la transacción, en milisegundos. */
  tiempoMaximo?: number;
  /** Lo que sigue a la operación confirmada. */
  despues?: (datos: { nombre: string }) => Promise<void>;
};

async function insertar(ctx: ContextoDeServicio, nombre: string): Promise<void> {
  await ctx.tx.$executeRaw`INSERT INTO prueba_acciones (nombre) VALUES (${nombre})`;
}

async function registrosGuardados(): Promise<string[]> {
  const filas = await db.$queryRaw<{ nombre: string }[]>`
    SELECT nombre FROM prueba_acciones ORDER BY id`;
  return filas.map((fila) => fila.nombre);
}

/** Acción de ejemplo con dependencias de prueba: crea un registro en la tabla de prueba. */
function escenario(opciones: Opciones = {}) {
  const orden: string[] = [];
  const eventos: EventoDeBitacora[] = [];
  const lineasDelRegistro: string[] = [];
  const limitar = crearLimitador({ puntos: 1, segundos: 600 }, 'prueba-de-accion');

  const definirAccion = crearClienteDeAcciones({
    obtenerSesion: () => {
      orden.push('sesion');
      const usuario: ContextoDeUsuario = {
        id: 'usuario-1',
        nombre: 'Ana Pérez',
        rol: 'Encargada de unidad',
        permisos: new PermisosQueAnotan(
          opciones.sesion === 'sin-permiso' ? [] : ['tarjetas.crear'],
          orden,
        ),
        alcances: new Map(),
      };
      return Promise.resolve(opciones.sesion === 'sin-sesion' ? null : usuario);
    },
    obtenerOrigen: () =>
      Promise.resolve({ ip: '203.0.113.7', agenteUsuario: 'Navegador de prueba' }),
    bitacora: {
      registrar(nuevos) {
        for (const evento of nuevos) orden.push(`bitacora:${evento.resultado}`);
        if (opciones.bitacoraFalla && nuevos.some((evento) => evento.resultado === 'OK')) {
          return Promise.reject(new Error('La bitácora no responde'));
        }
        eventos.push(...nuevos);
        return Promise.resolve();
      },
    },
    enTransaccion: transaccionDeLaAplicacion,
    registro: crearRegistro({
      destino: { write: (linea: string) => void lineasDelRegistro.push(linea) },
      nivel: 'info',
    }),
    exigirLimite: (_nombre, clave) => limitar(clave),
  });

  const servicioPorDefecto: Servicio = async (entrada, ctx) => {
    orden.push('servicio');
    await insertar(ctx, entrada.nombre);
    ctx.anotarEvento({
      entidadTipo: 'Prueba',
      entidadId: entrada.nombre,
      descripcion: `Se creó el registro ${entrada.nombre}`,
      datosDespues: { nombre: entrada.nombre },
    });
    return { nombre: entrada.nombre };
  };

  const accion = definirAccion({
    modulo: 'pruebas',
    accion: 'CREAR',
    descripcion: 'Registro de prueba creado',
    permiso: opciones.sobreSuPropiaCuenta ? SOBRE_SU_PROPIA_CUENTA : 'tarjetas.crear',
    limite: opciones.conLimite ? 'exportacion' : undefined,
    esquema: z
      .object({ nombre: z.string().trim().min(3, 'Escriba al menos 3 caracteres.') })
      .transform((entrada) => {
        orden.push('validacion');
        return entrada;
      }),
    servicio: opciones.servicio ?? servicioPorDefecto,
    tiempoMaximo: opciones.tiempoMaximo,
    despues: opciones.despues,
  });

  const lineas = () =>
    lineasDelRegistro.map((linea) => JSON.parse(linea) as Record<string, unknown>);
  return { orden, eventos, lineas, accion };
}

describe('B.4 cliente de acciones', () => {
  test('B.4 la acción de ejemplo recorre sesión, permiso, validación, servicio y bitácora en ese orden', async () => {
    const { orden, eventos, accion } = escenario();

    const resultado = await accion({ nombre: '  Tarjeta 1 ' });

    expect(resultado).toEqual({ ok: true, datos: { nombre: 'Tarjeta 1' } });
    expect(orden).toEqual(['sesion', 'permiso', 'validacion', 'servicio', 'bitacora:OK']);
    expect(await registrosGuardados()).toEqual(['Tarjeta 1']);
    expect(eventos).toEqual([
      expect.objectContaining({
        resultado: 'OK',
        modulo: 'pruebas',
        accion: 'CREAR',
        usuario: { id: 'usuario-1', nombre: 'Ana Pérez', rol: 'Encargada de unidad' },
        entidadTipo: 'Prueba',
        entidadId: 'Tarjeta 1',
        descripcion: 'Se creó el registro Tarjeta 1',
        datosDespues: { nombre: 'Tarjeta 1' },
        ip: '203.0.113.7',
        agenteUsuario: 'Navegador de prueba',
      }),
    ]);
  });

  test('B.4 rechaza sin sesión y lo registra como denegado', async () => {
    const { orden, eventos, accion } = escenario({ sesion: 'sin-sesion' });

    const resultado = await accion({ nombre: 'Tarjeta 1' });

    expect(resultado).toEqual({
      ok: false,
      error: {
        tipo: 'NO_AUTENTICADO',
        mensaje: 'Su sesión terminó. Vuelva a ingresar para continuar.',
        codigo: expect.stringMatching(CODIGO_DE_REFERENCIA) as string,
      },
    });
    expect(orden).toEqual(['sesion', 'bitacora:DENEGADO']);
    expect(eventos).toEqual([expect.objectContaining({ resultado: 'DENEGADO', usuario: null })]);
    expect(await registrosGuardados()).toEqual([]);
  });

  test('B.4 rechaza sin permiso y lo registra como denegado', async () => {
    const { orden, eventos, accion } = escenario({ sesion: 'sin-permiso' });

    const resultado = await accion({ nombre: 'Tarjeta 1' });

    expect(resultado).toMatchObject({
      ok: false,
      error: { tipo: 'SIN_PERMISO', mensaje: 'No tiene permiso para esta acción.' },
    });
    expect(orden).toEqual(['sesion', 'permiso', 'bitacora:DENEGADO']);
    expect(eventos).toEqual([
      expect.objectContaining({
        resultado: 'DENEGADO',
        usuario: expect.objectContaining({ id: 'usuario-1' }) as object,
      }),
    ]);
    expect(await registrosGuardados()).toEqual([]);
  });

  test('B.3 una acción sobre la propia cuenta no exige un permiso, pero sí la sesión', async () => {
    const { orden, eventos, accion } = escenario({
      sesion: 'sin-permiso',
      sobreSuPropiaCuenta: true,
    });

    expect(await accion({ nombre: 'Tarjeta 1' })).toEqual({
      ok: true,
      datos: { nombre: 'Tarjeta 1' },
    });
    expect(orden).toEqual(['sesion', 'validacion', 'servicio', 'bitacora:OK']);
    expect(eventos).toEqual([expect.objectContaining({ resultado: 'OK' })]);

    const sinSesion = escenario({ sesion: 'sin-sesion', sobreSuPropiaCuenta: true });
    expect(await sinSesion.accion({ nombre: 'Tarjeta 2' })).toMatchObject({
      ok: false,
      error: { tipo: 'NO_AUTENTICADO' },
    });
    expect(sinSesion.eventos).toEqual([expect.objectContaining({ resultado: 'DENEGADO' })]);
    expect(await registrosGuardados()).toEqual(['Tarjeta 1']);
  });

  test('BASE rechaza una entrada inválida con el error de cada campo', async () => {
    const { orden, eventos, accion } = escenario();

    const resultado = await accion({ nombre: 'ab' });

    expect(resultado).toEqual({
      ok: false,
      error: {
        tipo: 'VALIDACION',
        mensaje: 'Revise los datos marcados.',
        codigo: expect.stringMatching(CODIGO_DE_REFERENCIA) as string,
        campos: { nombre: ['Escriba al menos 3 caracteres.'] },
      },
    });
    expect(orden).toEqual(['sesion', 'permiso', 'bitacora:ERROR']);
    expect(eventos).toEqual([expect.objectContaining({ resultado: 'ERROR' })]);
  });

  test('BASE responde «no encontrado» cuando el registro está fuera de alcance', async () => {
    const { eventos, accion } = escenario({
      servicio: () => Promise.reject(new ErrorNoEncontrado('Unidad fuera del alcance del usuario')),
    });

    const resultado = await accion({ nombre: 'Tarjeta 1' });

    expect(resultado).toMatchObject({
      ok: false,
      error: { tipo: 'NO_ENCONTRADO', mensaje: 'No encontramos lo que busca.' },
    });
    expect(eventos).toEqual([expect.objectContaining({ resultado: 'DENEGADO' })]);
  });

  test('BASE una regla de negocio rechaza con su mensaje y deshace lo escrito', async () => {
    const { eventos, accion } = escenario({
      servicio: async (entrada, ctx) => {
        await insertar(ctx, entrada.nombre);
        throw new ErrorDeNegocio('El gasto supera el saldo disponible.');
      },
    });

    const resultado = await accion({ nombre: 'Tarjeta 1' });

    expect(resultado).toMatchObject({
      ok: false,
      error: { tipo: 'REGLA_DE_NEGOCIO', mensaje: 'El gasto supera el saldo disponible.' },
    });
    expect(await registrosGuardados()).toEqual([]);
    expect(eventos).toEqual([expect.objectContaining({ resultado: 'ERROR' })]);
  });

  test('BASE un error inesperado responde con código de referencia y sin detalles técnicos', async () => {
    const { eventos, lineas, accion } = escenario({
      servicio: () => Promise.reject(new Error('conexión rechazada por 10.0.0.5:5432')),
    });

    const resultado = await accion({ nombre: 'Tarjeta 1' });

    expect(resultado).toEqual({
      ok: false,
      error: {
        tipo: 'ERROR_INTERNO',
        mensaje: MENSAJE_DE_ERROR_INTERNO,
        codigo: expect.stringMatching(CODIGO_DE_REFERENCIA) as string,
      },
    });
    expect(JSON.stringify(resultado)).not.toContain('10.0.0.5');
    // El detalle queda solo en el registro del servidor, con el mismo código.
    const codigo = resultado.ok ? '' : resultado.error.codigo;
    expect(lineas()).toContainEqual(
      expect.objectContaining({
        msg: 'Error inesperado en una acción',
        codigo,
        err: expect.objectContaining({ message: 'conexión rechazada por 10.0.0.5:5432' }) as object,
      }),
    );
    expect(eventos).toEqual([expect.objectContaining({ resultado: 'ERROR' })]);
  });

  test('B.4 si la bitácora no se puede escribir, la operación no se confirma', async () => {
    const { orden, accion } = escenario({ bitacoraFalla: true });

    const resultado = await accion({ nombre: 'Tarjeta 1' });

    expect(resultado).toMatchObject({ ok: false, error: { tipo: 'ERROR_INTERNO' } });
    expect(orden).toEqual([
      'sesion',
      'permiso',
      'validacion',
      'servicio',
      'bitacora:OK',
      'bitacora:ERROR',
    ]);
    expect(await registrosGuardados()).toEqual([]);
  });

  test('L.5 B.4 una acción larga declara su plazo de transacción y, si lo pasa, no guarda nada ni deja un evento de éxito', async () => {
    /** Servicio que tarda 300 ms antes de escribir. */
    const servicioLento: Servicio = async (entrada, ctx) => {
      await new Promise((resolver) => setTimeout(resolver, 300));
      await insertar(ctx, entrada.nombre);
      return { nombre: entrada.nombre };
    };

    // Con un plazo de 100 ms, la transacción vence antes de que el servicio escriba.
    const conPlazoCorto = escenario({ servicio: servicioLento, tiempoMaximo: 100 });
    const vencida = await conPlazoCorto.accion({ nombre: 'Tarjeta lenta' });

    expect(vencida).toMatchObject({ ok: false, error: { tipo: 'ERROR_INTERNO' } });
    expect(conPlazoCorto.eventos.map((evento) => evento.resultado)).toEqual(['ERROR']);
    expect(await registrosGuardados()).toEqual([]);

    // Sin plazo propio rige el de Prisma, 5 segundos, y el mismo servicio termina.
    const conPlazoDePrisma = escenario({ servicio: servicioLento });
    const terminada = await conPlazoDePrisma.accion({ nombre: 'Tarjeta lenta' });

    expect(terminada).toEqual({ ok: true, datos: { nombre: 'Tarjeta lenta' } });
    expect(await registrosGuardados()).toEqual(['Tarjeta lenta']);
  });

  test('BASE el límite de uso rechaza la acción al superarlo', async () => {
    const { eventos, accion } = escenario({ conLimite: true });

    expect(await accion({ nombre: 'Tarjeta 1' })).toMatchObject({ ok: true });
    expect(await accion({ nombre: 'Tarjeta 2' })).toMatchObject({
      ok: false,
      error: { tipo: 'LIMITE_EXCEDIDO' },
    });
    expect(eventos.map((evento) => evento.resultado)).toEqual(['OK', 'DENEGADO']);
    expect(await registrosGuardados()).toEqual(['Tarjeta 1']);
  });

  test('O.4 lo que sigue a una acción corre con la operación ya confirmada, y si falla la respuesta no cambia', async () => {
    const vistos: string[][] = [];
    const conDespues = escenario({
      despues: async () => {
        // Fuera de la transacción, otra conexión ya ve lo que guardó la acción.
        vistos.push(await registrosGuardados());
      },
    });

    expect(await conDespues.accion({ nombre: 'Tarjeta 1' })).toEqual({
      ok: true,
      datos: { nombre: 'Tarjeta 1' },
    });
    expect(conDespues.orden).toEqual([
      'sesion',
      'permiso',
      'validacion',
      'servicio',
      'bitacora:OK',
    ]);
    expect(vistos).toEqual([['Tarjeta 1']]);

    const conFallo = escenario({
      despues: () => Promise.reject(new Error('El almacén no responde')),
    });

    expect(await conFallo.accion({ nombre: 'Tarjeta 2' })).toEqual({
      ok: true,
      datos: { nombre: 'Tarjeta 2' },
    });
    expect(await registrosGuardados()).toEqual(['Tarjeta 1', 'Tarjeta 2']);
    expect(conFallo.eventos.map((evento) => evento.resultado)).toEqual(['OK']);
    expect(conFallo.lineas()).toContainEqual(
      expect.objectContaining({
        msg: 'Error después de confirmar una acción',
        modulo: 'pruebas',
        accion: 'CREAR',
        err: expect.objectContaining({ message: 'El almacén no responde' }) as object,
      }),
    );
  });

  test('O.4 lo que sigue a una acción no corre si la acción se rechaza', async () => {
    let corrio = false;
    const { accion } = escenario({
      servicio: () => Promise.reject(new ErrorDeNegocio('No corresponde.')),
      despues: () => {
        corrio = true;
        return Promise.resolve();
      },
    });

    expect(await accion({ nombre: 'Tarjeta 1' })).toMatchObject({ ok: false });
    expect(corrio).toBe(false);
  });

  test('BASE si la operación no se confirma, lo que el servicio hizo fuera de la base se deshace en orden inverso', async () => {
    const deshechos: string[] = [];
    /** Guarda dos cosas fuera de la base, como un archivo en el almacén, y termina con `final`. */
    const servicio =
      (final: () => Promise<void>): Servicio =>
      async (entrada, ctx) => {
        await insertar(ctx, entrada.nombre);
        for (const paso of ['primero', 'segundo']) {
          ctx.alDeshacer?.(() => {
            deshechos.push(`${paso} ${entrada.nombre}`);
            return Promise.resolve();
          });
        }
        await final();
        return { nombre: entrada.nombre };
      };

    // Una regla de negocio la rechaza.
    const rechazada = escenario({
      servicio: servicio(() => Promise.reject(new ErrorDeNegocio('No corresponde.'))),
    });
    expect(await rechazada.accion({ nombre: 'Tarjeta 1' })).toMatchObject({
      ok: false,
      error: { tipo: 'REGLA_DE_NEGOCIO', mensaje: 'No corresponde.' },
    });
    expect(deshechos).toEqual(['segundo Tarjeta 1', 'primero Tarjeta 1']);

    // El servicio terminó, pero la bitácora no se pudo escribir: tampoco se confirma.
    const sinBitacora = escenario({
      bitacoraFalla: true,
      servicio: servicio(() => Promise.resolve()),
    });
    expect(await sinBitacora.accion({ nombre: 'Tarjeta 2' })).toMatchObject({
      ok: false,
      error: { tipo: 'ERROR_INTERNO' },
    });
    expect(deshechos.slice(2)).toEqual(['segundo Tarjeta 2', 'primero Tarjeta 2']);

    // Confirmada: no se deshace nada.
    const confirmada = escenario({ servicio: servicio(() => Promise.resolve()) });
    expect(await confirmada.accion({ nombre: 'Tarjeta 3' })).toEqual({
      ok: true,
      datos: { nombre: 'Tarjeta 3' },
    });
    expect(deshechos).toHaveLength(4);
    expect(await registrosGuardados()).toEqual(['Tarjeta 3']);
  });

  test('BASE si no se puede deshacer, queda en el registro del servidor y la respuesta no cambia', async () => {
    const { accion, eventos, lineas } = escenario({
      servicio: (_entrada, ctx) => {
        ctx.alDeshacer?.(() => Promise.reject(new Error('El almacén no responde')));
        return Promise.reject(new ErrorDeNegocio('No corresponde.'));
      },
    });

    expect(await accion({ nombre: 'Tarjeta 1' })).toMatchObject({
      ok: false,
      error: { tipo: 'REGLA_DE_NEGOCIO', mensaje: 'No corresponde.' },
    });
    expect(eventos.map((evento) => evento.resultado)).toEqual(['ERROR']);
    expect(lineas()).toContainEqual(
      expect.objectContaining({
        msg: 'No se pudo deshacer lo que hizo una acción que no se confirmó',
        modulo: 'pruebas',
        accion: 'CREAR',
        err: expect.objectContaining({ message: 'El almacén no responde' }) as object,
      }),
    );
  });
});

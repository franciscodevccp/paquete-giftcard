import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { PrismaClient } from '@/generated/prisma/client';
import { db } from '@/server/db';
import { crearRegistro } from '@/server/registro';
import { ejecutarTarea } from '@/server/trabajos/ejecutar';
import { latido } from '@/server/trabajos/latido';
import { iniciarProcesoDeTrabajos } from '@/server/trabajos/proceso';
import type { TareaProgramada } from '@/server/trabajos/tarea';
import { TAREAS } from '@/server/trabajos/tareas';

import { desconectarDueno, limpiarBase } from './utilidades/base';

/** Conexión de pg-boss a la base de pruebas, con el usuario giftcard_trabajos. */
function conexionDeTrabajos(): string {
  const url = process.env.DATABASE_URL_TRABAJOS;
  if (!url) {
    throw new Error('Falta DATABASE_URL_TRABAJOS: las pruebas la reciben de vitest.config.mts.');
  }
  return url;
}

function registrosDe(tarea: string) {
  return db.ejecucionTarea.findMany({ where: { tarea }, orderBy: { franja: 'asc' } });
}

beforeEach(async () => {
  await limpiarBase();
});

afterAll(async () => {
  await desconectarDueno();
  await db.$disconnect();
});

describe('BASE ejecución de una tarea programada', () => {
  test('BASE la tarea de ejemplo puede ejecutarse dos veces sin duplicar efectos', async () => {
    expect(await ejecutarTarea(latido, new Date('2026-12-02T13:00:04Z'), db)).toBe('ejecutada');
    // Un reintento, o un segundo proceso, dentro de la misma franja: no hace nada.
    expect(await ejecutarTarea(latido, new Date('2026-12-02T13:07:30Z'), db)).toBe('ya-ejecutada');
    // La franja siguiente sí corre.
    expect(await ejecutarTarea(latido, new Date('2026-12-02T13:15:01Z'), db)).toBe('ejecutada');

    const registros = await registrosDe(latido.nombre);
    expect(registros.map((registro) => registro.franja.toISOString())).toEqual([
      '2026-12-02T13:00:00.000Z',
      '2026-12-02T13:15:00.000Z',
    ]);
    expect(registros[0]?.detalle).toEqual({ proceso: 'trabajos' });
  });

  test('BASE dos ejecuciones simultáneas de la misma franja dejan un solo registro', async () => {
    const instante = new Date('2026-12-02T13:30:00Z');

    const resultados = await Promise.all([
      ejecutarTarea(latido, instante, db),
      ejecutarTarea(latido, instante, db),
    ]);

    expect(resultados.sort()).toEqual(['ejecutada', 'ya-ejecutada']);
    expect(await registrosDe(latido.nombre)).toHaveLength(1);
  });

  test('BASE una tarea que falla no deja efectos ni registro, y se puede reintentar', async () => {
    let intentos = 0;
    const fragil: TareaProgramada = {
      ...latido,
      nombre: 'prueba.fragil',
      ejecutar: async ({ tx, franja }) => {
        intentos += 1;
        // Un efecto de la tarea, que se deshace si la tarea falla.
        await tx.ejecucionTarea.create({ data: { tarea: `prueba.efecto-${intentos}`, franja } });
        if (intentos === 1) throw new Error('Falla de prueba');
        return { intento: intentos };
      },
    };
    const instante = new Date('2026-12-02T14:00:00Z');

    await expect(ejecutarTarea(fragil, instante, db)).rejects.toThrow('Falla de prueba');
    expect(await db.ejecucionTarea.count()).toBe(0);

    expect(await ejecutarTarea(fragil, instante, db)).toBe('ejecutada');
    const registros = await db.ejecucionTarea.findMany({ orderBy: { tarea: 'asc' } });
    expect(registros.map(({ tarea, detalle }) => ({ tarea, detalle }))).toEqual([
      { tarea: 'prueba.efecto-2', detalle: null },
      { tarea: 'prueba.fragil', detalle: { intento: 2 } },
    ]);
  });

  test('BASE el usuario de las colas no puede leer ni escribir los datos de la plataforma', async () => {
    const colas = new PrismaClient({
      adapter: new PrismaPg({ connectionString: conexionDeTrabajos() }),
    });
    try {
      await expect(colas.$queryRawUnsafe('SELECT count(*) FROM ejecucion_tarea')).rejects.toThrow(
        /permission denied for table ejecucion_tarea/,
      );
      await expect(
        colas.$executeRawUnsafe('CREATE TABLE public.tabla_no_permitida (id integer)'),
      ).rejects.toThrow(/permission denied for schema public/);
    } finally {
      await colas.$disconnect();
    }
  });
});

describe('I.1 proceso de trabajos', () => {
  let proceso: Awaited<ReturnType<typeof iniciarProcesoDeTrabajos>> | undefined;

  async function iniciar() {
    proceso = await iniciarProcesoDeTrabajos({
      conexion: conexionDeTrabajos(),
      tareas: TAREAS,
      registro: crearRegistro({ nivel: 'silent' }),
      // Las tareas quedan agendadas, pero ninguna corre sola durante la prueba.
      enviarAgendadas: false,
    });
    return proceso;
  }

  afterEach(async () => {
    await proceso?.detener();
    proceso = undefined;
  }, 30_000);

  test(
    'I.1 el proceso de trabajos agenda cada tarea en hora de Chile',
    { timeout: 30_000 },
    async () => {
      const { boss } = await iniciar();

      const agenda = await boss.getSchedules();

      expect(agenda.map(({ name, cron, timezone }) => ({ name, cron, timezone }))).toEqual(
        expect.arrayContaining(
          TAREAS.map((tarea) => ({
            name: tarea.nombre,
            cron: tarea.horario,
            timezone: 'America/Santiago',
          })),
        ),
      );
    },
  );

  test(
    'I.1 la tarea de ejemplo corre en el proceso de trabajos y deja registro',
    { timeout: 30_000 },
    async () => {
      const { boss } = await iniciar();

      const id = await boss.send(latido.nombre);
      expect(id).toEqual(expect.any(String));

      const trabajo = await vi.waitFor(
        async () => {
          const [actual] = await boss.findJobs(latido.nombre, { id: id ?? '' });
          expect(actual?.state).toBe('completed');
          return actual!;
        },
        { timeout: 20_000, interval: 250 },
      );

      const registros = await registrosDe(latido.nombre);
      expect(registros).toHaveLength(1);
      expect(registros[0]).toMatchObject({
        franja: latido.franja(trabajo.createdOn),
        detalle: { proceso: 'trabajos' },
      });
    },
  );
});

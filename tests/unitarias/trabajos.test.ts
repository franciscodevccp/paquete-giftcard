import { describe, expect, test } from 'vitest';

import { ErrorDeEntorno } from '@/server/entorno';
import { latido } from '@/server/trabajos/latido';
import { conexionDeTrabajos } from '@/server/trabajos/proceso';
import { cierreDeSesionesVencidas } from '@/server/trabajos/sesiones';
import { inicioDeFranja, ZONA_HORARIA_DE_LAS_TAREAS } from '@/server/trabajos/tarea';
import { TAREAS } from '@/server/trabajos/tareas';

/** Mensaje del error que lanza `funcion`, o vacío si no lanza. */
function mensajeDeError(funcion: () => unknown): string {
  try {
    funcion();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return '';
}

describe('BASE tareas programadas', () => {
  test('BASE la franja de 15 minutos empieza en el cuarto de hora', () => {
    const franja = (instante: string) => inicioDeFranja(new Date(instante), 15).toISOString();

    expect(franja('2026-12-02T01:46:06.352Z')).toBe('2026-12-02T01:45:00.000Z');
    expect(franja('2026-12-02T01:45:00.000Z')).toBe('2026-12-02T01:45:00.000Z');
    expect(franja('2026-12-02T01:59:59.999Z')).toBe('2026-12-02T01:45:00.000Z');
    expect(franja('2026-12-02T02:00:00.000Z')).toBe('2026-12-02T02:00:00.000Z');
  });

  test('BASE cada tarea tiene un nombre propio y un horario cron en hora de Chile', () => {
    expect(ZONA_HORARIA_DE_LAS_TAREAS).toBe('America/Santiago');

    const nombres = TAREAS.map((tarea) => tarea.nombre);
    expect(new Set(nombres).size).toBe(nombres.length);
    for (const tarea of TAREAS) {
      expect(tarea.horario.trim().split(/\s+/)).toHaveLength(5);
    }
    expect(TAREAS).toContain(latido);
    expect(latido).toMatchObject({ nombre: 'sistema.latido', horario: '*/15 * * * *' });
    expect(TAREAS).toContain(cierreDeSesionesVencidas);
    expect(cierreDeSesionesVencidas).toMatchObject({
      nombre: 'sesiones.cerrar_vencidas',
      horario: '*/15 * * * *',
    });
  });

  test('BASE el proceso de trabajos exige DATABASE_URL_TRABAJOS y no muestra su valor', () => {
    const valida = 'postgresql://giftcard_trabajos:clave-secreta@localhost:5433/giftcard';
    expect(conexionDeTrabajos({ DATABASE_URL_TRABAJOS: ` ${valida} ` })).toBe(valida);

    expect(() => conexionDeTrabajos({})).toThrow(ErrorDeEntorno);
    expect(mensajeDeError(() => conexionDeTrabajos({ DATABASE_URL_TRABAJOS: '  ' }))).toContain(
      'DATABASE_URL_TRABAJOS: es obligatoria',
    );

    const mensaje = mensajeDeError(() =>
      conexionDeTrabajos({ DATABASE_URL_TRABAJOS: 'https://usuario:clave-secreta@ejemplo.cl' }),
    );
    expect(mensaje).toContain('DATABASE_URL_TRABAJOS: debe ser una URL postgresql://');
    expect(mensaje).not.toContain('clave-secreta');
  });
});

import { afterAll, describe, expect, test } from 'vitest';

import { GET } from '@/app/api/salud/route';
import { db } from '@/server/db';

afterAll(async () => {
  await db.$disconnect();
});

describe('K.14 ruta de salud', () => {
  test('K.14 /api/salud consulta la base real y solo da el detalle al monitor', async () => {
    const publica = await GET(new Request('http://localhost/api/salud'));
    expect(publica.status).toBe(200);
    expect(publica.headers.get('cache-control')).toBe('no-store');
    expect(await publica.json()).toEqual({ estado: 'ok' });

    const delMonitor = await GET(
      new Request('http://localhost/api/salud', {
        headers: { authorization: `Bearer ${process.env.MONITOR_TOKEN ?? ''}` },
      }),
    );
    expect(await delMonitor.json()).toMatchObject({
      estado: 'ok',
      baseDeDatos: 'ok',
      version: 'desarrollo',
    });
  });
});

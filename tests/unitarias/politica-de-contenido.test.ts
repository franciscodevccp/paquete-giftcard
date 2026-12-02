import { describe, expect, test } from 'vitest';

import { generarNonce, politicaDeContenido } from '@/server/politica-de-contenido';

describe('BASE política de contenido', () => {
  test('B.6 la política de producción exige nonce, prohíbe marcos y fuerza HTTPS', () => {
    const politica = politicaDeContenido('abc123', false);

    expect(politica).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(politica).not.toContain('unsafe-eval');
    expect(politica).toContain("frame-ancestors 'none'");
    expect(politica).toContain("object-src 'none'");
    expect(politica).toContain('upgrade-insecure-requests');
  });

  test('BASE en desarrollo la política permite eval para React y no fuerza HTTPS', () => {
    const politica = politicaDeContenido('abc123', true);

    expect(politica).toContain("'nonce-abc123' 'strict-dynamic' 'unsafe-eval'");
    expect(politica).not.toContain('upgrade-insecure-requests');
  });

  test('BASE cada nonce es nuevo e impredecible', () => {
    const nonces = new Set(Array.from({ length: 100 }, generarNonce));

    expect(nonces.size).toBe(100);
    for (const nonce of nonces) expect(nonce).toMatch(/^[A-Za-z0-9+/]{40,}={0,2}$/);
  });
});

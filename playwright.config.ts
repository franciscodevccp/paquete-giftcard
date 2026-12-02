import { readFileSync } from 'node:fs';

import { defineConfig, devices } from '@playwright/test';
import { parse } from 'dotenv';

import { ARCHIVO_DE_SESION } from './tests/e2e/utilidades/sesion';

/**
 * Pruebas de extremo a extremo (tests/e2e/).
 *
 * Por defecto levantan `pnpm dev` con los valores falsos de `.env.example`, para que corran igual en
 * cualquier equipo. Con `E2E_URL` se prueban contra un servidor ya levantado, por ejemplo la DEMO.
 * Corren en tres perfiles: escritorio, un teléfono Android y un iPhone (O.7). Antes, la preparación
 * (tests/e2e/sesion.setup.ts) ingresa con la cuenta de prueba y guarda la sesión que usan.
 */
const urlExterna = process.env.E2E_URL;
const urlLocal = 'http://localhost:3000';

/**
 * En el equipo no hay nginx que fije `X-Real-IP`: cada corrida se presenta con una IP propia, del
 * rango reservado para documentación, para que sus intentos fallidos no se sumen al límite por IP de
 * la corrida anterior. Contra la DEMO no se envía: ahí la fija el nginx del servidor.
 */
const ipDeLaCorrida = `2001:db8::${(Date.now() % 0xffff).toString(16)}`;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: urlExterna ?? urlLocal,
    locale: 'es-CL',
    timezoneId: 'America/Santiago',
    trace: 'on-first-retry',
    extraHTTPHeaders: urlExterna ? {} : { 'x-real-ip': ipDeLaCorrida },
  },
  projects: [
    { name: 'preparacion', testMatch: /.*\.setup\.ts/ },
    {
      name: 'escritorio',
      use: { ...devices['Desktop Chrome'], storageState: ARCHIVO_DE_SESION },
      dependencies: ['preparacion'],
    },
    {
      name: 'android',
      use: { ...devices['Pixel 7'], storageState: ARCHIVO_DE_SESION },
      dependencies: ['preparacion'],
    },
    {
      name: 'iphone',
      use: { ...devices['iPhone 15'], storageState: ARCHIVO_DE_SESION },
      dependencies: ['preparacion'],
    },
  ],
  webServer: urlExterna
    ? undefined
    : {
        command: 'pnpm dev',
        url: urlLocal,
        reuseExistingServer: !process.env.CI,
        env: parse(readFileSync('.env.example', 'utf8')),
        timeout: 120_000,
      },
});

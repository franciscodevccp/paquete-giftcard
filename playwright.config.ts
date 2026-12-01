import { readFileSync } from 'node:fs';

import { defineConfig, devices } from '@playwright/test';
import { parse } from 'dotenv';

/**
 * Pruebas de extremo a extremo (tests/e2e/).
 *
 * Por defecto levantan `pnpm dev` con los valores falsos de `.env.example`, para que corran igual en
 * cualquier equipo. Con `E2E_URL` se prueban contra un servidor ya levantado, por ejemplo la DEMO.
 * Los perfiles de Android e iPhone se agregan en la tarea T0.3.
 */
const urlExterna = process.env.E2E_URL;
const urlLocal = 'http://localhost:3000';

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
  },
  projects: [{ name: 'escritorio', use: { ...devices['Desktop Chrome'] } }],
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

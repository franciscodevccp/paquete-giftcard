import { readFileSync } from 'node:fs';

import { defineConfig, devices } from '@playwright/test';
import { parse } from 'dotenv';

/**
 * Pruebas de extremo a extremo (tests/e2e/).
 *
 * Por defecto levantan `pnpm dev` con los valores falsos de `.env.example`, para que corran igual en
 * cualquier equipo. Con `E2E_URL` se prueban contra un servidor ya levantado, por ejemplo la DEMO.
 * Corren en tres perfiles: escritorio, un teléfono Android y un iPhone (O.7).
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
  projects: [
    { name: 'escritorio', use: { ...devices['Desktop Chrome'] } },
    { name: 'android', use: { ...devices['Pixel 7'] } },
    { name: 'iphone', use: { ...devices['iPhone 15'] } },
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

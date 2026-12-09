import { defineConfig, devices } from '@playwright/test';

import { ARCHIVO_DE_SESION } from './tests/e2e/utilidades/sesion';
import {
  carrilDeLaCopia,
  entornoLocalDeDesarrollo,
  PUERTO_PRINCIPAL,
} from './tests/entorno-local.mts';

/**
 * Pruebas de extremo a extremo (tests/e2e/).
 *
 * Por defecto levantan `pnpm dev` con los valores falsos de `.env.example`, para que corran igual en
 * cualquier equipo. En un carril de trabajo en paralelo (docs/operacion/trabajo-en-paralelo.md), el
 * servidor usa las bases y el puerto del carril, y corren con dos procesos, porque los carriles
 * comparten el equipo. Con `E2E_URL` se prueban contra un servidor ya levantado, por ejemplo la DEMO.
 * Corren en tres perfiles: escritorio, un teléfono Android y un iPhone (O.7). Antes, la preparación
 * (tests/e2e/sesion.setup.ts) ingresa con la cuenta de prueba y guarda la sesión que usan.
 */
const urlExterna = process.env.E2E_URL;
const carril = carrilDeLaCopia();
const puertoLocal = carril?.puerto ?? PUERTO_PRINCIPAL;
const urlLocal = `http://localhost:${puertoLocal}`;

/**
 * En el equipo no hay nginx que fije `X-Real-IP`: cada corrida y cada perfil se presentan con una IP
 * propia, del rango reservado para documentación, para que sus intentos no se sumen a los límites por
 * IP de otra corrida o de otro perfil. Contra la DEMO no se envía: ahí la fija el nginx del servidor.
 */
const ipDeLaCorrida = `2001:db8::${(Date.now() % 0xffff).toString(16)}`;
const cabecerasDelPerfil = (perfil: number): Record<string, string> =>
  urlExterna ? {} : { 'x-real-ip': `${ipDeLaCorrida}:${perfil}` };

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  workers: carril ? 2 : undefined,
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
    {
      name: 'preparacion',
      testMatch: /.*\.setup\.ts/,
      use: { extraHTTPHeaders: cabecerasDelPerfil(0) },
    },
    {
      name: 'escritorio',
      use: {
        ...devices['Desktop Chrome'],
        storageState: ARCHIVO_DE_SESION,
        extraHTTPHeaders: cabecerasDelPerfil(1),
      },
      dependencies: ['preparacion'],
    },
    {
      name: 'android',
      use: {
        ...devices['Pixel 7'],
        storageState: ARCHIVO_DE_SESION,
        extraHTTPHeaders: cabecerasDelPerfil(2),
      },
      dependencies: ['preparacion'],
    },
    {
      name: 'iphone',
      use: {
        ...devices['iPhone 15'],
        storageState: ARCHIVO_DE_SESION,
        extraHTTPHeaders: cabecerasDelPerfil(3),
      },
      dependencies: ['preparacion'],
    },
  ],
  webServer: urlExterna
    ? undefined
    : {
        command: 'pnpm dev',
        url: urlLocal,
        reuseExistingServer: !process.env.CI,
        env: { ...entornoLocalDeDesarrollo(), PORT: String(puertoLocal) },
        timeout: 120_000,
      },
});

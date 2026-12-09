import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

import { expect, test as preparar } from '@playwright/test';

import {
  ARCHIVO_DE_SESION,
  credencialesDePrueba,
  MOTIVO_SIN_CREDENCIALES,
  SIN_SESION,
} from './utilidades/sesion';
import { entornoLocalDeDesarrollo } from '../entorno-local.mts';

/**
 * Preparación de las pruebas de extremo a extremo: ingresa una vez con la cuenta de prueba y guarda
 * la sesión, que usan las pruebas de las pantallas de la plataforma.
 */
preparar('ingresa con la cuenta de prueba y guarda su sesión', async ({ page }) => {
  // El plazo cubre la semilla y las dos esperas de abajo (30 s y 60 s): con el plazo común de 30 s,
  // la prueba se cortaba antes de que el servidor de desarrollo terminara de compilar `/inicio`.
  preparar.setTimeout(180_000);
  mkdirSync(dirname(ARCHIVO_DE_SESION), { recursive: true });
  writeFileSync(ARCHIVO_DE_SESION, JSON.stringify(SIN_SESION));

  const credenciales = credencialesDePrueba();
  preparar.skip(!credenciales, MOTIVO_SIN_CREDENCIALES);
  if (!credenciales) return;

  if (!process.env.E2E_URL) {
    // En el equipo, la semilla crea la cuenta si todavía no existe (en un carril, en su base).
    execSync('pnpm db:sembrar', {
      env: { ...process.env, ...entornoLocalDeDesarrollo() },
      stdio: 'pipe',
    });
  }

  await page.goto('/ingresar');
  // La primera vez, el servidor de desarrollo compila cada pantalla: con varios carriles corriendo
  // pruebas, `/inicio` tardó hasta 14 s en responder (PROGRESO.md, notas de los carriles 2 y 3).
  await expect(page.getByRole('button', { name: 'Ingresar' })).toBeEnabled({ timeout: 30_000 });
  await page.getByLabel('Correo').fill(credenciales.correo);
  await page.getByLabel('Contraseña').fill(credenciales.clave);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).toHaveURL(/\/inicio$/, { timeout: 60_000 });

  await page.context().storageState({ path: ARCHIVO_DE_SESION });
});

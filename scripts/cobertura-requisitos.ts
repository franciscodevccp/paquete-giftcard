/**
 * `pnpm requisitos`: lista los ID de requisitos (docs/01 y docs/02) que todavía no tienen una
 * prueba cuyo nombre empiece con ese ID. Solo informa: no falla cuando faltan pruebas.
 */
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  agruparPorLetra,
  calcularCobertura,
  extraerNombresDePruebas,
  extraerObligatorios,
  extraerOpcionalesOfrecidas,
  idsAlInicio,
} from './lib/cobertura';

const raiz = process.cwd();
const leer = (ruta: string) => readFileSync(join(raiz, ruta), 'utf8');

const obligatorios = extraerObligatorios(leer('docs/01-requisitos-obligatorios.md'));
const opcionales = extraerOpcionalesOfrecidas(leer('docs/02-funcionalidades-opcionales.md'));

const idsConPrueba = new Set<string>();
for (const archivo of globSync(['tests/**/*.ts', 'tests/**/*.tsx'], { cwd: raiz })) {
  for (const nombre of extraerNombresDePruebas(leer(archivo))) {
    for (const id of idsAlInicio(nombre)) idsConPrueba.add(id);
  }
}

const cobertura = calcularCobertura([...obligatorios, ...opcionales], idsConPrueba);
const faltan = new Set(cobertura.sinPrueba);

function informar(titulo: string, ids: readonly string[]) {
  const sinPrueba = ids.filter((id) => faltan.has(id));
  console.log(`\n${titulo}: ${sinPrueba.length} de ${ids.length} sin prueba`);
  for (const [letra, grupo] of agruparPorLetra(sinPrueba)) {
    console.log(`  ${letra}: ${grupo.join(', ')}`);
  }
}

console.log('Requisitos sin prueba (el nombre de la prueba debe empezar con el ID)');
informar('Obligatorios', obligatorios);
informar('Opcionales ofrecidas', opcionales);

if (cobertura.desconocidos.length > 0) {
  console.log(
    `\nID usados en pruebas que no existen en docs/01 ni en docs/02: ${cobertura.desconocidos.join(', ')}`,
  );
}

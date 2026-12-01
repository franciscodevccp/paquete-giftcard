import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

import { MENU_PRINCIPAL } from '@/components/estructura/menu-principal';

/** Lee la tabla «Menú principal» de docs/06: entrada, ruta y permiso mínimo. */
function menuDeLasBases() {
  const documento = readFileSync('docs/06-modulos-y-pantallas.md', 'utf8');
  const seccion = documento.split('## Menú principal')[1]?.split('\n## ')[0] ?? '';
  return seccion
    .split('\n')
    .filter((linea) => /^\| [^-|]/.test(linea) && !linea.startsWith('| Entrada'))
    .map((linea) => {
      const [titulo = '', ruta = '', permiso = ''] = linea
        .split('|')
        .slice(1, 4)
        .map((celda) => celda.trim());
      return {
        titulo,
        ruta: ruta.replaceAll('`', ''),
        permiso: permiso === 'Todos' ? null : (/`([^`]+)`/.exec(permiso)?.[1] ?? permiso),
      };
    });
}

describe('BASE menú principal', () => {
  test('BASE el menú principal usa los nombres, rutas y permisos de las bases', () => {
    const menu = MENU_PRINCIPAL.map(({ titulo, ruta, permiso }) => ({ titulo, ruta, permiso }));

    expect(menuDeLasBases()).toHaveLength(13);
    expect(menu).toEqual(menuDeLasBases());
  });
});

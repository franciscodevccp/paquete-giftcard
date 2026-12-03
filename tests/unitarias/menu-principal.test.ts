import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

import {
  MENU_PRINCIPAL,
  puedeVerEntrada,
  rutasVisibles,
} from '@/components/estructura/menu-principal';
import { ROLES_INICIALES } from '@/server/permisos/roles-iniciales';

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

/** Rutas del menú que ve quien tiene el rol de sistema `nombre`. */
function rutasDelRol(nombre: string): string[] {
  const rol = ROLES_INICIALES.find((inicial) => inicial.nombre === nombre);
  if (!rol) throw new Error(`No existe el rol ${nombre}`);
  return rutasVisibles(new Set(rol.permisos));
}

describe('B.2 menú según los permisos', () => {
  test('B.2 un usuario sin el permiso no ve la opción en el menú', () => {
    expect(rutasVisibles(new Set())).toEqual(['/ayuda']);
    expect(rutasVisibles(new Set(['panel.ver', 'tarjetas.ver']))).toEqual([
      '/inicio',
      '/tarjetas',
      '/ayuda',
    ]);
    expect(rutasDelRol('Soporte del proveedor')).toEqual(['/inicio', '/soporte', '/ayuda']);
    expect(rutasDelRol('Administrador de plataforma')).toEqual(
      MENU_PRINCIPAL.map((entrada) => entrada.ruta).filter((ruta) => ruta !== '/revision'),
    );
  });

  test('B.2 Administración aparece con cualquier permiso de administración', () => {
    const administracion = MENU_PRINCIPAL.find((entrada) => entrada.ruta === '/administracion');
    if (!administracion) throw new Error('Falta la entrada Administración');

    expect(puedeVerEntrada(new Set(['admin.unidades']), administracion)).toBe(true);
    expect(puedeVerEntrada(new Set(['admin.correos']), administracion)).toBe(true);
    expect(puedeVerEntrada(new Set(['auditoria.ver_bitacora']), administracion)).toBe(false);
    expect(puedeVerEntrada(new Set(['administracion']), administracion)).toBe(false);
  });
});

describe('B.2 B.3 B.4 entrada de auditoría', () => {
  test('B.3 B.4 Auditoría aparece con el permiso de consultar la bitácora o el registro de accesos', () => {
    const auditoria = MENU_PRINCIPAL.find((entrada) => entrada.ruta === '/auditoria');
    if (!auditoria) throw new Error('Falta la entrada Auditoría');

    expect(puedeVerEntrada(new Set(['auditoria.ver_bitacora']), auditoria)).toBe(true);
    expect(puedeVerEntrada(new Set(['auditoria.ver_accesos']), auditoria)).toBe(true);
    expect(puedeVerEntrada(new Set(['admin.usuarios']), auditoria)).toBe(false);
    expect(rutasDelRol('Auditor')).toContain('/auditoria');
  });
});

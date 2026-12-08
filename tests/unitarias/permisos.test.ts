import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

import { ErrorDeNegocio, ErrorNoEncontrado, ErrorSinPermiso } from '@/server/errores';
import {
  CLAVES_DE_PERMISO,
  esClaveDePermiso,
  moduloDe,
  MODULOS_DE_PERMISO,
  PERMISOS,
  permisosPorModulo,
  type ClaveDePermiso,
} from '@/server/permisos/catalogo';
import { armarContexto, raicesDe, type ContextoDeUsuario } from '@/server/permisos/contexto';
import { ROL_DEL_ADMINISTRADOR, ROLES_INICIALES } from '@/server/permisos/roles-iniciales';
import {
  exigirOtraPersona,
  exigirOtroAprobador,
  exigirQueNoSeaAutor,
  exigirQueNoTengaElRol,
  NO_CAMBIA_SUS_ROLES,
  NO_CAMBIA_UN_ROL_QUE_TIENE,
} from '@/server/permisos/segregacion';
import {
  estaEnAlcance,
  exigirAlcance,
  exigirPermisoNacional,
  tieneAlcanceNacional,
} from '@/server/permisos/verificar';

const DOCUMENTO = readFileSync('docs/03-roles-y-permisos.md', 'utf8');

/** Filas de la tabla de una sección de docs/03, como celdas sin espacios a los lados. */
function filasDeLaSeccion(titulo: string): string[][] {
  const seccion = DOCUMENTO.split(`## ${titulo}`)[1]?.split('\n## ')[0] ?? '';
  return seccion
    .split('\n')
    .filter((linea) => linea.startsWith('|') && !/^\|\s*-/.test(linea))
    .map((linea) =>
      linea
        .split('|')
        .slice(1, -1)
        .map((celda) => celda.trim()),
    );
}

/** Tabla «Catálogo de permisos»: módulo, clave y lo que permite. */
function catalogoDeLasBases() {
  let modulo = '';
  return filasDeLaSeccion('Catálogo de permisos')
    .filter(([, clave = '']) => clave.startsWith('`'))
    .map(([celdaDeModulo = '', clave = '', permite = '']) => {
      modulo = celdaDeModulo || modulo;
      return { modulo, clave: clave.replaceAll('`', ''), permite };
    });
}

/** Claves de cada fila de la «Matriz inicial de roles y permisos». */
const CLAVES_DE_CADA_FILA: Record<string, readonly ClaveDePermiso[]> = {
  'Panel (ver y personalizar)': ['panel.ver', 'panel.personalizar'],
  'Panel: definir el panel por defecto de un rol (O.9)': ['panel.definir_por_defecto'],
  'Tarjetas: ver': ['tarjetas.ver'],
  'Tarjetas: crear, carga masiva, editar, ajustar monto': [
    'tarjetas.crear',
    'tarjetas.cargar_masivo',
    'tarjetas.editar',
    'tarjetas.ajustar_monto',
  ],
  'Tarjetas: cambiar estado, reemitir': ['tarjetas.cambiar_estado', 'tarjetas.reemitir'],
  'Tarjetas: cerrar': ['tarjetas.cerrar'],
  'Asignaciones: ver': ['asignaciones.ver'],
  'Asignaciones: traspasar, crear, entregar, anular': [
    'asignaciones.traspasar',
    'asignaciones.crear',
    'asignaciones.registrar_entrega',
    'asignaciones.anular',
  ],
  'Asignaciones: confirmar recepción': ['asignaciones.confirmar_recepcion'],
  'Rendiciones: ver': ['rendiciones.ver'],
  'Rendiciones: crear, enviar, anular borrador': [
    'rendiciones.crear',
    'rendiciones.enviar',
    'rendiciones.anular',
  ],
  'Revisión: ver y revisar': ['revision.ver', 'revision.revisar'],
  'Revisión: aprobar y firmar': ['revision.aprobar', 'revision.firmar'],
  'Saldos: ver': ['saldos.ver'],
  'Saldos: reintegros, devoluciones, anular movimiento': [
    'saldos.registrar_reintegro',
    'saldos.registrar_devolucion',
    'saldos.anular_movimiento',
  ],
  'Alertas: ver': ['alertas.ver'],
  'Alertas: configurar': ['alertas.configurar'],
  'Documentos: ver y descargar': ['documentos.ver', 'documentos.descargar'],
  'Documentos: cargar': ['documentos.cargar'],
  'Documentos: anular': ['documentos.anular'],
  'Reportes: ver y exportar': ['reportes.ver', 'reportes.exportar'],
  'Reportes: personalizar': ['reportes.personalizar'],
  'Auditoría: bitácora, accesos, exportar': [
    'auditoria.ver_bitacora',
    'auditoria.ver_accesos',
    'auditoria.exportar',
  ],
  'Soporte: crear ticket': ['soporte.crear_ticket'],
  'Soporte: ver todos': ['soporte.ver_todos'],
  'Soporte: gestionar tickets': ['soporte.gestionar'],
  'Soporte: publicar avisos e informes': ['soporte.publicar_avisos'],
  'Administración (todos)': CLAVES_DE_PERMISO.filter((clave) => clave.startsWith('admin.')),
};

/** Permisos de cada rol según la matriz de docs/03, en el orden de sus columnas. */
function matrizDeLasBases(): string[][] {
  const filas = filasDeLaSeccion('Matriz inicial de roles y permisos').filter(
    ([grupo]) => grupo !== 'Grupo de permisos',
  );
  return Array.from({ length: 8 }, (_, columna) =>
    filas
      .filter((celdas) => celdas[columna + 1] === '●')
      .flatMap(([grupo = '']) => {
        const claves = CLAVES_DE_CADA_FILA[grupo];
        if (!claves) throw new Error(`Fila de la matriz sin claves en la prueba: ${grupo}`);
        return claves;
      })
      .sort(),
  );
}

function usuario(alcances: Partial<Record<ClaveDePermiso, string[]>>): ContextoDeUsuario {
  const mapa = new Map(Object.entries(alcances) as [ClaveDePermiso, string[]][]);
  return {
    id: 'u-1',
    nombre: 'Persona de prueba',
    rol: null,
    permisos: new Set(mapa.keys()),
    alcances: mapa,
  };
}

describe('B.2 catálogo de permisos', () => {
  test('B.2 el catálogo tiene las claves de docs/03, con su módulo y lo que permite', () => {
    const catalogo = CLAVES_DE_PERMISO.map((clave) => ({
      modulo: MODULOS_DE_PERMISO[moduloDe(clave)],
      clave,
      permite: PERMISOS[clave],
    }));

    // 52 claves hasta T2.3; T2.4 separa `tarjetas.ajustar_monto` de `tarjetas.editar` (docs/03).
    expect(catalogoDeLasBases()).toHaveLength(53);
    expect(catalogo).toEqual(catalogoDeLasBases());
  });

  test('B.2 la matriz de permisos agrupa todas las claves por módulo, en el orden del catálogo', () => {
    const grupos = permisosPorModulo();

    expect(grupos.map((grupo) => grupo.nombre)).toEqual(Object.values(MODULOS_DE_PERMISO));
    expect(grupos.flatMap((grupo) => grupo.permisos.map((permiso) => permiso.clave))).toEqual(
      CLAVES_DE_PERMISO,
    );
    expect(grupos[0]?.permisos[0]).toEqual({
      clave: 'panel.ver',
      descripcion: 'Ver el panel de inicio',
    });
  });

  test('B.2 solo reconoce las claves del catálogo', () => {
    expect(esClaveDePermiso('tarjetas.ver')).toBe(true);
    for (const clave of ['tarjetas.borrar', 'constructor', 'toString', '__proto__', '']) {
      expect(esClaveDePermiso(clave), clave).toBe(false);
    }
  });
});

describe('B.1 B.2 roles de sistema', () => {
  test('B.2 los roles de sistema traen la matriz inicial de docs/03', () => {
    const matriz = matrizDeLasBases();
    const todas = Object.values(CLAVES_DE_CADA_FILA).flat();

    // Cada clave del catálogo está en una sola fila de la matriz.
    expect([...todas].sort()).toEqual([...CLAVES_DE_PERMISO].sort());
    expect(ROLES_INICIALES).toHaveLength(8);
    ROLES_INICIALES.forEach((rol, columna) => {
      expect([...rol.permisos].sort(), rol.nombre).toEqual(matriz[columna]);
      expect(new Set(rol.permisos).size, rol.nombre).toBe(rol.permisos.length);
    });
  });

  test('B.1 los roles de sistema llevan el nombre y la descripción de docs/03', () => {
    const roles = filasDeLaSeccion('Roles iniciales')
      .filter(([nombre]) => nombre !== 'Rol')
      .map(([nombre = '', , , queHace = '']) => ({ nombre, descripcion: `${queHace}.` }));

    expect(ROLES_INICIALES.map(({ nombre, descripcion }) => ({ nombre, descripcion }))).toEqual(
      roles,
    );
    expect(roles.map((rol) => rol.nombre)).toContain(ROL_DEL_ADMINISTRADOR);
  });
});

describe('B.1 contexto del usuario', () => {
  test('B.1 suma los permisos de sus roles vigentes, cada uno con el alcance de sus asignaciones', () => {
    const contexto = armarContexto({ id: 'u-1', nombre: 'Encargada de prueba' }, [
      { rol: 'Revisor', ruta: '/nac/r08/', permisos: ['revision.ver', 'tarjetas.ver'] },
      {
        rol: 'Encargado regional',
        ruta: '/nac/r05/',
        permisos: ['tarjetas.ver', 'tarjetas.crear'],
      },
      { rol: 'Revisor', ruta: '/nac/r08/rf-041/', permisos: ['revision.ver', 'tarjetas.ver'] },
      // Una clave que salió del catálogo no cuenta.
      { rol: 'Revisor', ruta: '/nac/r13/', permisos: ['tarjetas.borrar'] },
    ]);

    expect(contexto).toEqual({
      id: 'u-1',
      nombre: 'Encargada de prueba',
      rol: 'Encargado regional, Revisor',
      permisos: new Set(['revision.ver', 'tarjetas.ver', 'tarjetas.crear']),
      alcances: new Map([
        ['revision.ver', ['/nac/r08/']],
        ['tarjetas.ver', ['/nac/r05/', '/nac/r08/']],
        ['tarjetas.crear', ['/nac/r05/']],
      ]),
    });
  });

  test('B.1 sin roles vigentes no tiene permisos ni rol', () => {
    expect(armarContexto({ id: 'u-1', nombre: 'Persona nueva' }, [])).toEqual({
      id: 'u-1',
      nombre: 'Persona nueva',
      rol: null,
      permisos: new Set(),
      alcances: new Map(),
    });
  });

  test('B.1 una unidad de alcance ya cubre a las que dependen de ella', () => {
    expect(raicesDe(['/nac/r08/rf-041/', '/nac/r08/', '/nac/r05/', '/nac/r08/'])).toEqual([
      '/nac/r05/',
      '/nac/r08/',
    ]);
    expect(raicesDe(['/nac/r08/', '/nac/'])).toEqual(['/nac/']);
    // La barra final separa códigos que empiezan igual.
    expect(raicesDe(['/nac/r1/', '/nac/r10/'])).toEqual(['/nac/r1/', '/nac/r10/']);
    expect(raicesDe([])).toEqual([]);
  });
});

describe('B.2 alcance de los permisos', () => {
  test('B.2 el alcance nacional es el de la Dirección Nacional', () => {
    const nacional = usuario({ 'admin.roles': ['/nac/'] });
    const regional = usuario({ 'admin.roles': ['/nac/r08/'] });

    expect(tieneAlcanceNacional(nacional, 'admin.roles')).toBe(true);
    expect(tieneAlcanceNacional(regional, 'admin.roles')).toBe(false);
    expect(tieneAlcanceNacional(nacional, 'admin.usuarios')).toBe(false);
    expect(() => exigirPermisoNacional(nacional, 'admin.roles')).not.toThrow();
    expect(() => exigirPermisoNacional(regional, 'admin.roles')).toThrow(ErrorSinPermiso);
  });

  test('B.2 una unidad está en el alcance si depende de una unidad de alcance; si no, «no encontrado»', () => {
    const regional = usuario({ 'admin.unidades': ['/nac/r08/'] });

    expect(estaEnAlcance(regional, 'admin.unidades', '/nac/r08/rf-041/')).toBe(true);
    expect(estaEnAlcance(regional, 'admin.unidades', '/nac/r05/')).toBe(false);
    expect(estaEnAlcance(regional, 'admin.unidades', '/nac/')).toBe(false);
    expect(estaEnAlcance(regional, 'tarjetas.ver', '/nac/r08/')).toBe(false);
    expect(() => exigirAlcance(regional, 'admin.unidades', '/nac/r05/')).toThrow(ErrorNoEncontrado);
  });
});

describe('B.1 B.2 segregación de funciones', () => {
  test('B.1 B.2 nadie cambia sus propios roles ni un rol que tiene vigente', () => {
    expect(() => exigirOtraPersona('u-1', 'u-1', NO_CAMBIA_SUS_ROLES)).toThrow(
      new ErrorDeNegocio(NO_CAMBIA_SUS_ROLES),
    );
    expect(() => exigirOtraPersona('u-1', 'u-2', NO_CAMBIA_SUS_ROLES)).not.toThrow();
    expect(() => exigirQueNoTengaElRol(true)).toThrow(
      new ErrorDeNegocio(NO_CAMBIA_UN_ROL_QUE_TIENE),
    );
    expect(() => exigirQueNoTengaElRol(false)).not.toThrow();
  });

  test('BASE quien creó o envió una rendición no la revisa, y nadie aprueba dos niveles salvo el parámetro', () => {
    const rendicion = { creadaPorId: 'u-1', enviadaPorId: 'u-2' };

    expect(() => exigirQueNoSeaAutor('u-1', rendicion)).toThrow(ErrorDeNegocio);
    expect(() => exigirQueNoSeaAutor('u-2', rendicion)).toThrow(ErrorDeNegocio);
    expect(() => exigirQueNoSeaAutor('u-3', rendicion)).not.toThrow();
    expect(() => exigirOtroAprobador('u-1', ['u-1'], false)).toThrow(ErrorDeNegocio);
    expect(() => exigirOtroAprobador('u-1', ['u-1'], true)).not.toThrow();
    expect(() => exigirOtroAprobador('u-1', ['u-2'], false)).not.toThrow();
  });
});

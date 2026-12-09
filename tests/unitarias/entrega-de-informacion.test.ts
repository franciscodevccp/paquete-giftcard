import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

import { nombreSeguro } from '@/server/entrega/archivos';
import { identificador, literal } from '@/server/entrega/base-de-datos';
import {
  campoCsv,
  fechaHoraDeChile,
  lineaCsv,
  lineaCsvNeutralizada,
  marcaDeChile,
  neutralizarFormula,
} from '@/server/entrega/csv';
import { carpetaDelDocumento } from '@/server/entrega/documentos';
import { partir } from '@/server/entrega/reportes';

/**
 * Piezas de la entrega de información (T10.4: K.24, K.25, K.26, K.27): el formato de los CSV, los
 * nombres de los archivos, los literales del SQL, las fechas y las partes de un reporte.
 */

describe('K.24 K.27 CSV de la entrega', () => {
  test('K.24 un valor nulo queda vacío y sin comillas, y un texto vacío va entre comillas', () => {
    expect(campoCsv(null)).toBe('');
    expect(campoCsv('')).toBe('""');
    expect(lineaCsv(['a', null, '', 'b'])).toBe('a,,"",b\r\n');
  });

  test('K.24 un texto con coma, comillas o salto de línea va entre comillas, con las comillas dobladas', () => {
    expect(campoCsv('Biobío, Concepción')).toBe('"Biobío, Concepción"');
    expect(campoCsv('dijo "hola"')).toBe('"dijo ""hola"""');
    expect(campoCsv('primera\nsegunda')).toBe('"primera\nsegunda"');
    expect(campoCsv('primera\r\nsegunda')).toBe('"primera\r\nsegunda"');
    expect(campoCsv('Residencia Familiar RF-041')).toBe('Residencia Familiar RF-041');
  });

  test('K.27 un texto que empieza como una fórmula lleva un apóstrofo delante', () => {
    for (const formula of ['=1+1', '+56912345678', '-5', '@SUMA(A1)', '\tx', '\rx']) {
      expect(neutralizarFormula(formula)).toBe(`'${formula}`);
    }
    expect(neutralizarFormula('Factura 1.234')).toBe('Factura 1.234');
    expect(neutralizarFormula('')).toBe('');
    expect(lineaCsvNeutralizada(['=HIPERVINCULO("x")', null, '5'])).toBe(
      `"'=HIPERVINCULO(""x"")",,5\r\n`,
    );
  });
});

describe('K.25 nombres de los archivos', () => {
  test('K.25 el nombre de un archivo no lleva separadores ni caracteres reservados', () => {
    expect(nombreSeguro('boleta 1/2:3*?.pdf')).toBe('boleta 1_2_3__.pdf');
    expect(nombreSeguro('..\\..\\secreto.pdf')).toBe('.._.._secreto.pdf');
    expect(nombreSeguro('factura.pdf. . ')).toBe('factura.pdf');
    expect(nombreSeguro('   ')).toBe('archivo');
    expect(nombreSeguro('Boleta de Concepción.jpg')).toBe('Boleta de Concepción.jpg');
  });

  test('K.25 un nombre reservado de Windows cambia y un nombre largo se corta con su extensión', () => {
    expect(nombreSeguro('CON')).toBe('archivo-CON');
    expect(nombreSeguro('nul.txt')).toBe('archivo-nul.txt');
    const largo = nombreSeguro(`${'a'.repeat(300)}.pdf`);
    expect(largo).toHaveLength(120);
    expect(largo.endsWith('.pdf')).toBe(true);
  });

  test('K.25 un documento va a la carpeta de su primer vínculo, o a «sin-vinculo»', () => {
    expect(carpetaDelDocumento({ vinculos: ['GC-2026-0001', null, null, null] })).toBe(
      'documentos/tarjetas/GC-2026-0001',
    );
    expect(carpetaDelDocumento({ vinculos: [null, 'ASG-2026-000001', null, null] })).toBe(
      'documentos/asignaciones/ASG-2026-000001',
    );
    expect(carpetaDelDocumento({ vinculos: [null, null, 'TRA-2026-000001', null] })).toBe(
      'documentos/traspasos/TRA-2026-000001',
    );
    expect(carpetaDelDocumento({ vinculos: [null, null, null, null] })).toBe(
      'documentos/sin-vinculo',
    );
  });

  test('K.25 el respaldo de un gasto va a la carpeta de su rendición, y el adjunto de un ticket a la del ticket', () => {
    const gasto = '0193b1c2-7d4e-7a00-8000-000000000001';
    expect(
      carpetaDelDocumento({ vinculos: [null, null, null, null, 'REN-2026-000001', gasto, null] }),
    ).toBe('documentos/rendiciones/REN-2026-000001');
    // El gasto nunca elige la carpeta: sin su rendición, el documento no tendría dónde ir.
    expect(carpetaDelDocumento({ vinculos: [null, null, null, null, null, gasto, null] })).toBe(
      'documentos/sin-vinculo',
    );
    expect(
      carpetaDelDocumento({ vinculos: [null, null, null, null, 'REN-2026-000001', null, null] }),
    ).toBe('documentos/rendiciones/REN-2026-000001');
    expect(
      carpetaDelDocumento({ vinculos: [null, null, null, null, null, null, 'TKT-2026-000001'] }),
    ).toBe('documentos/tickets/TKT-2026-000001');
  });
});

describe('K.24 literales del SQL', () => {
  test('K.24 un texto va entre comillas simples, dobladas, y la barra invertida queda tal cual', () => {
    expect(literal(null)).toBe('NULL');
    expect(literal("O'Higgins")).toBe("'O''Higgins'");
    expect(literal('C:\\carpeta')).toBe("'C:\\carpeta'");
    expect(literal('')).toBe("''");
  });

  test('K.24 un nombre de tabla o de columna va entre comillas dobles', () => {
    expect(identificador('user')).toBe('"user"');
    expect(identificador('raro"nombre')).toBe('"raro""nombre"');
  });
});

describe('K.26 K.27 fechas y partes', () => {
  test('K.27 las fechas de la entrega se muestran en hora de Chile', () => {
    // 09-12-2026 es horario de verano: UTC-3.
    const instante = new Date('2026-12-09T16:05:09.000Z');
    expect(fechaHoraDeChile(instante)).toBe('09-12-2026 13:05:09');
    expect(marcaDeChile(instante)).toBe('2026-12-09-1305');
    // 01-07-2026 es horario de invierno: UTC-4.
    expect(fechaHoraDeChile(new Date('2026-07-01T03:30:00.000Z'))).toBe('30-06-2026 23:30:00');
  });

  test('K.26 un reporte con más filas que el máximo se parte, y el último trozo lleva el resto', () => {
    const filas = Array.from({ length: 12 }, (_, indice) => indice);
    expect(partir(filas, 5).map((parte) => parte.length)).toEqual([5, 5, 2]);
    expect(partir(filas, 12)).toEqual([filas]);
    expect(partir([], 5)).toEqual([]);
  });
});

describe('K.23 servicio de la entrega en la DEMO', () => {
  test('K.23 `pnpm exportar-todo` corre el script de la entrega', () => {
    const paquete = JSON.parse(readFileSync('package.json', 'utf8')) as {
      scripts: Record<string, string>;
    };
    expect(paquete.scripts['exportar-todo']).toBe('tsx scripts/exportar-todo.ts');
  });

  test('K.23 el servicio `entrega` corre solo a mano, lee el almacén sin poder cambiarlo y escribe en su carpeta', () => {
    const compose = readFileSync('docker/demo/compose.yml', 'utf8');
    // Hasta el servicio siguiente o su comentario, sea cual sea: desde T14.2 lo sigue `reinicio`,
    // no `app`.
    const inicio = compose.indexOf('\n  entrega:\n');
    expect(inicio).toBeGreaterThan(0);
    const fin = compose.slice(inicio + 1).search(/\n {2}\S|\n\S/);
    const servicio = compose.slice(inicio, inicio + 1 + fin);
    expect(servicio).toContain("profiles: ['entrega']");
    expect(servicio).toContain("command: ['pnpm', 'exportar-todo', '--destino', '/entrega']");
    expect(servicio).toContain('- almacen:/datos/almacen:ro');
    expect(servicio).toContain('- /srv/giftcard/entrega:/entrega');
    expect(servicio).toContain('cap_drop: [ALL]');
    // Sin la contraseña del administrador de la semilla.
    expect(servicio).not.toContain('semilla.env');
  });
});

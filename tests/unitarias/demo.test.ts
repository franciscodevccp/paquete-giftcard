import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import {
  AVISO_DEL_REINICIO,
  HORA_DEL_REINICIO,
  LEYENDA_DE_LA_DEMO,
  reglasDeRobots,
  robotsDeLaPagina,
  ultimoReinicioDeLaDemo,
} from '@/lib/demo';
import {
  cuentasDeLasVariables,
  ejecutarOrdenDeReinicio,
  limpiarAlmacenLocal,
  type ConsolaDelReinicio,
} from '@/server/demo/reinicio';

/** Protección de la DEMO (T14.2): sostiene a todos los requisitos, sin un ID propio. */

describe('BASE señales de la DEMO', () => {
  test('BASE en la DEMO, robots.txt no permite nada y cada página pide no indexarse', () => {
    expect(reglasDeRobots('demo')).toEqual({ rules: { userAgent: '*', disallow: '/' } });
    expect(robotsDeLaPagina('demo')).toEqual({ index: false, follow: false });

    for (const ambiente of ['desarrollo', 'produccion'] as const) {
      expect(reglasDeRobots(ambiente)).toEqual({ rules: { userAgent: '*', allow: '/' } });
      expect(robotsDeLaPagina(ambiente)).toBeUndefined();
    }
    expect(AVISO_DEL_REINICIO).toBe(
      'Los datos de demostración se restablecen cada día a las 03:00',
    );
  });

  test('BASE los topes de la DEMO cuentan desde el último reinicio de las 03:00 de Chile', () => {
    const casos: [string, string][] = [
      // Verano (UTC−3): las 03:00 son las 06:00 UTC.
      ['2026-12-10T06:00:00.000Z', '2026-12-10T06:00:00.000Z'],
      ['2026-12-10T05:59:59.999Z', '2026-12-09T06:00:00.000Z'],
      ['2026-12-10T23:30:00.000Z', '2026-12-10T06:00:00.000Z'],
      // Invierno (UTC−4): las 03:00 son las 07:00 UTC.
      ['2026-07-15T07:00:00.000Z', '2026-07-15T07:00:00.000Z'],
      ['2026-07-15T06:30:00.000Z', '2026-07-14T07:00:00.000Z'],
      // Día del cambio de hora de septiembre: el reloj salta de las 24:00 a la 01:00.
      ['2026-09-06T06:00:00.000Z', '2026-09-06T06:00:00.000Z'],
      ['2026-09-06T05:30:00.000Z', '2026-09-05T07:00:00.000Z'],
    ];
    for (const [ahora, esperado] of casos) {
      expect(ultimoReinicioDeLaDemo(new Date(ahora)).toISOString(), ahora).toBe(esperado);
    }
  });
});

describe('BASE comprobación de las cuentas de demostración', () => {
  test('B.8 lee de semilla.env el correo y la contraseña de cada cuenta de demostración', () => {
    expect(
      cuentasDeLasVariables({
        PATH: '/usr/bin',
        SEMILLA_ADMINISTRADOR_CORREO: 'administrador@ejemplo.cl',
        SEMILLA_ADMINISTRADOR_CLAVE: 'clave-del-administrador',
        SEMILLA_RESPONSABLE_CORREO: ' responsable@ejemplo.cl ',
        SEMILLA_RESPONSABLE_CLAVE: 'clave-del-responsable',
        SEMILLA_SOPORTE_CORREO: 'soporte@ejemplo.cl',
        SEMILLA_REVISOR_CORREO: '',
        SEMILLA_REVISOR_CLAVE: 'clave-del-revisor',
        SEMILLA_AUDITOR_CLAVE: 'clave-sin-correo',
      }),
    ).toEqual({
      cuentas: [
        {
          variable: 'ADMINISTRADOR',
          correo: 'administrador@ejemplo.cl',
          clave: 'clave-del-administrador',
        },
        {
          variable: 'RESPONSABLE',
          correo: 'responsable@ejemplo.cl',
          clave: 'clave-del-responsable',
        },
      ],
      problemas: [
        'Falta SEMILLA_AUDITOR_CORREO, el correo de la contraseña SEMILLA_AUDITOR_CLAVE.',
        'SEMILLA_REVISOR_CORREO está vacía.',
        'Falta SEMILLA_SOPORTE_CLAVE, la contraseña de soporte@ejemplo.cl.',
      ],
    });
  });
});

describe('BASE limpieza del almacén en el reinicio', () => {
  const ANTES = new Date('2026-12-10T06:00:00.000Z');
  const viejo = new Date('2026-12-09T15:00:00.000Z');
  const enUso = '2026/12/0b4f3c39-5f62-4a34-9d6c-1a0a5e1f9b01';
  const huerfano = '2026/12/7c9e6679-7425-40de-944b-e07fc1f90ae7';
  const reciente = '2026/12/3f2504e0-4f89-41d3-9a0c-0305e82c3301';
  let carpeta: string;

  async function archivo(clave: string, fecha: Date) {
    const ruta = join(carpeta, ...clave.split('/'));
    await mkdir(join(ruta, '..'), { recursive: true });
    await writeFile(ruta, 'contenido de prueba');
    await utimes(ruta, fecha, fecha);
  }

  async function claves(): Promise<string[]> {
    const entradas = await readdir(carpeta, { recursive: true, withFileTypes: true });
    return entradas
      .filter((entrada) => entrada.isFile())
      .map((entrada) =>
        join(entrada.parentPath, entrada.name)
          .slice(carpeta.length + 1)
          .replaceAll('\\', '/'),
      )
      .sort();
  }

  beforeEach(async () => {
    carpeta = await mkdtemp(join(tmpdir(), 'reinicio-almacen-'));
  });

  afterEach(async () => {
    await rm(carpeta, { recursive: true, force: true });
  });

  test('BASE borra solo los archivos de la plataforma anteriores al corte que la base no usa', async () => {
    await archivo(enUso, viejo);
    await archivo(huerfano, viejo);
    await archivo(reciente, new Date(ANTES.getTime() + 60_000));
    await archivo('LEEME.txt', viejo);
    await archivo('2026/12/no-es-una-clave.pdf', viejo);

    const resultado = await limpiarAlmacenLocal(carpeta, new Set([enUso]), ANTES);

    expect(resultado).toEqual({ archivos: 5, borrados: 1, ajenos: 2, problemas: [] });
    expect(await claves()).toEqual(
      ['2026/12/no-es-una-clave.pdf', enUso, reciente, 'LEEME.txt'].sort(),
    );
  });

  test('BASE un almacén que todavía no existe no tiene nada que limpiar', async () => {
    expect(await limpiarAlmacenLocal(join(carpeta, 'no-existe'), new Set(), ANTES)).toEqual({
      archivos: 0,
      borrados: 0,
      ajenos: 0,
      problemas: [],
    });
  });
});

describe('BASE órdenes del reinicio', () => {
  /** Una consola de prueba, sin base: cualquier consulta falla. */
  function consola(variables: Record<string, string | undefined>) {
    const salida: string[] = [];
    const avisos: string[] = [];
    const sinBase = new Proxy(
      {},
      {
        get() {
          throw new Error('La orden no debía usar la base.');
        },
      },
    ) as ConsolaDelReinicio['db'];
    return {
      salida,
      avisos,
      consola: {
        variables,
        db: sinBase,
        ahora: () => new Date('2026-12-10T06:00:00.000Z'),
        escribir: (texto: string) => salida.push(texto),
        avisar: (texto: string) => avisos.push(texto),
      } satisfies ConsolaDelReinicio,
    };
  }

  test('BASE fuera de la DEMO, el reinicio no hace nada', async () => {
    for (const ENTORNO of ['desarrollo', 'produccion', undefined]) {
      const prueba = consola({ ENTORNO });
      expect(await ejecutarOrdenDeReinicio(['comprobar'], prueba.consola)).toBe(1);
      expect(prueba.avisos).toEqual([
        'El reinicio diario es solo de la DEMO (ENTORNO=demo): no se hizo nada.',
      ]);
    }
  });

  test('BASE una orden o unos argumentos inválidos muestran el uso, sin tocar la base', async () => {
    const invalidas = [
      [],
      ['borrar'],
      ['comprobar', 'de-mas'],
      ['cerrar'],
      ['cerrar', '--desde', 'ayer', '--base-anterior', 'giftcard_anterior_20261210_0300'],
      [
        'cerrar',
        '--desde',
        '2026-12-10T06:00:00Z',
        '--base-anterior',
        'giftcard',
        '--minutos',
        '1',
        '--informes',
        '0',
      ],
      [
        'cerrar',
        '--desde',
        '2026-12-10T06:00:00Z',
        '--base-anterior',
        'giftcard_anterior_20261210_0300',
        '--minutos',
        '-1',
        '--informes',
        '0',
      ],
      ['cerrar', '--otra', 'opcion'],
    ];
    for (const argumentos of invalidas) {
      const prueba = consola({ ENTORNO: 'demo' });
      expect(await ejecutarOrdenDeReinicio(argumentos, prueba.consola), argumentos.join(' ')).toBe(
        2,
      );
      expect(prueba.avisos[0]).toMatch(/^Uso: pnpm reinicio-demo comprobar/);
    }
  });
});

describe('BASE reinicio diario en el servidor de la DEMO', () => {
  const leer = (ruta: string) => readFileSync(ruta, 'utf8');

  /** Las posiciones de cada paso en el texto. Fallan si falta alguno. */
  function posiciones(texto: string, pasos: string[]): number[] {
    return pasos.map((paso) => {
      const posicion = texto.indexOf(paso);
      expect(posicion, paso).toBeGreaterThan(0);
      return posicion;
    });
  }

  test('BASE arma y comprueba la base nueva antes de detener la DEMO, y recién entonces cambia de base', () => {
    const script = leer('docker/demo/reiniciar-demo.sh');
    expect(script).toContain('set -euo pipefail');
    const principal = script.slice(script.indexOf('\nprincipal() {'));
    const pasos = posiciones(principal, [
      "grep --quiet '^name: giftcard-demo$' compose.yml",
      'trap al_terminar EXIT',
      'flock --wait 1800 9',
      'while respaldo_en_curso; do',
      'psql_en postgres -c "DROP DATABASE IF EXISTS $SIGUIENTE WITH (FORCE)"',
      'psql_en postgres -c "CREATE DATABASE $SIGUIENTE OWNER giftcard_migraciones"',
      'export BASE_DE_DATOS=$SIGUIENTE',
      'compose --profile migraciones run --rm migraciones',
      'compose --profile semilla run --rm -T semilla < /dev/null',
      'compose --profile reinicio run --rm -T reinicio comprobar < /dev/null',
      'unset BASE_DE_DATOS',
      'copiar_minutos "$(ultimo_minuto "$SIGUIENTE")"',
      'ETAPA=detenida',
      'compose stop worker',
      'compose stop app',
      'copiar_informes',
      'cambiar_bases giftcard "$ANTERIOR" "$SIGUIENTE"',
      'ETAPA=cambiada',
      'compose up --detach --wait --wait-timeout 120 app worker && sana',
      'ETAPA=lista',
      'RESULTADO=ok',
      'compose --profile reinicio run --rm -T reinicio cerrar --desde "$desde"',
      'borrar_bases_viejas',
    ]);
    expect(pasos).toEqual([...pasos].sort((a, b) => a - b));
    expect(script).toContain('ANTERIOR=giftcard_anterior_$MARCA');
    expect(script).toContain('MARCA=$(TZ=America/Santiago date +%Y%m%d_%H%M)');
  });

  test('BASE si la base nueva no queda sana, la DEMO vuelve a la del día', () => {
    const script = leer('docker/demo/reiniciar-demo.sh');
    const alTerminar = script.slice(
      script.indexOf('al_terminar() {'),
      script.indexOf('principal() {'),
    );
    expect(alTerminar).toMatch(/detenida\)[\s\S]*?levantar_la_demo/);
    expect(alTerminar).toMatch(/cambiada\)[\s\S]*?volver_a_la_base_del_dia/);
    expect(alTerminar).toContain('echo "$linea" >> "$REGISTRO"');
    expect(script).toContain('cambiar_bases giftcard "$FALLIDA" "$ANTERIOR"');

    // El cambio de nombres va en una sola transacción, con las conexiones cerradas.
    const cambio = script.slice(script.indexOf('cambiar_bases() {'));
    const pasos = posiciones(cambio, [
      'WITH ALLOW_CONNECTIONS false',
      'pg_terminate_backend(pid)',
      'psql_en postgres --single-transaction',
      'RENAME TO $nuevo_nombre',
      'RENAME TO $actual',
      'ALTER DATABASE $nuevo_nombre WITH ALLOW_CONNECTIONS true',
    ]);
    expect(pasos).toEqual([...pasos].sort((a, b) => a - b));

    // Solo borra las bases de reinicios anteriores, nunca la del día que acaba de quedar aparte.
    const borrado = script.slice(script.indexOf('borrar_bases_viejas() {'));
    expect(borrado).toContain("format('DROP DATABASE %I WITH (FORCE)', datname)");
    expect(borrado).toContain("datname <> '$ANTERIOR'");
    expect(borrado).toContain("date --date='7 days ago'");
  });

  test('BASE conserva la medición de disponibilidad con su contenido y su huella', () => {
    const script = leer('docker/demo/reiniciar-demo.sh');
    expect(script).toContain(
      `-c "\\\\copy (SELECT minuto FROM chequeo_monitor WHERE minuto > '$1' ORDER BY minuto) TO STDOUT"`,
    );
    expect(script).toContain(`-c '\\copy chequeo_monitor (minuto) FROM pstdin'`);
    expect(script).toContain('FROM informe_disponibilidad i LEFT JOIN "user" u');
    expect(script).toContain(
      'INSERT INTO informe_disponibilidad SELECT * FROM informe_copiado ON CONFLICT DO NOTHING',
    );
  });

  test('BASE el temporizador corre cada día a la hora del reinicio, y no al encender', () => {
    const temporizador = leer('docker/demo/giftcard-reinicio.timer');
    expect(temporizador).toMatch(
      new RegExp(`^OnCalendar=\\*-\\*-\\* ${HORA_DEL_REINICIO}:00 America/Santiago$`, 'm'),
    );
    expect(temporizador).toMatch(/^Persistent=false$/m);

    const servicio = leer('docker/demo/giftcard-reinicio.service');
    expect(servicio).toMatch(/^Type=oneshot$/m);
    expect(servicio).toMatch(/^ExecStart=\/bin\/bash \/srv\/giftcard\/reiniciar-demo\.sh$/m);
    expect(servicio).toMatch(/^TimeoutStopSec=5min$/m);
  });

  test('BASE la semilla y las migraciones del reinicio van a la base nueva, y la aplicación no', () => {
    const compose = leer('docker/demo/compose.yml');
    const servicio = (nombre: string) => {
      const inicio = compose.indexOf(`\n  ${nombre}:\n`);
      expect(inicio, nombre).toBeGreaterThan(0);
      // Hasta el servicio siguiente o su comentario.
      const fin = compose.slice(inicio + 1).search(/\n {2}\S|\n\S/);
      return compose.slice(inicio, inicio + 1 + fin);
    };

    for (const nombre of ['migraciones', 'semilla']) {
      expect(servicio(nombre)).toContain('@db:5432/${BASE_DE_DATOS:-giftcard}');
    }
    for (const nombre of ['app', 'worker']) {
      expect(servicio(nombre)).not.toContain('BASE_DE_DATOS');
    }

    const reinicio = servicio('reinicio');
    expect(reinicio).toContain("entrypoint: ['pnpm', 'reinicio-demo']");
    expect(reinicio).toContain('env_file: [aplicacion.env, semilla.env]');
    expect(reinicio).toContain('ENTORNO: demo');
    expect(reinicio).toContain('@db:5432/${BASE_DE_DATOS:-giftcard}');
    expect(reinicio).toContain('- almacen:/datos/almacen');
  });

  test('BASE el despliegue no corre junto con el reinicio, y lo instala después de quedar sano', () => {
    const despliegue = leer('docker/demo/desplegar-en-servidor.sh');
    const pasos = posiciones(despliegue, [
      'exec 9> "$BASE/operacion.lock"',
      'flock --wait 1800 9',
      'paso "Construcción de la versión $VERSION"',
      'paso "Cambio de versión"',
      'paso "Respaldo diario"',
      'paso "Reinicio diario"',
      'install -m 700 "$FUENTE/docker/demo/reiniciar-demo.sh" .',
      '"$FUENTE/docker/demo/giftcard-reinicio.timer" /etc/systemd/system/',
      'systemctl enable giftcard-reinicio.timer',
      'systemctl restart giftcard-reinicio.timer',
      'instalar_pagina_de_mantencion\ninstalar_nginx\n',
      'paso "Limpieza"',
    ]);
    expect(pasos).toEqual([...pasos].sort((a, b) => a - b));
    expect(leer('docker/demo/reiniciar-demo.sh')).toContain('exec 9> "$BASE/operacion.lock"');

    // nginx se recarga solo si sus reglas cambiaron y las acepta.
    const nginx = despliegue.slice(despliegue.indexOf('instalar_nginx() {'));
    const recarga = posiciones(nginx, [
      'if [ "$cambio" = si ]; then',
      'if nginx -t; then',
      'systemctl reload nginx',
    ]);
    expect(recarga).toEqual([...recarga].sort((a, b) => a - b));
  });

  test('BASE mientras la aplicación no responde, nginx muestra la página de mantención de la DEMO', () => {
    const reglas = leer('docker/demo/nginx-giftcard.conf');
    expect(reglas).toContain('error_page 502 504 =503 /mantencion-giftcard.html;');
    expect(reglas).toMatch(/location = \/mantencion-giftcard\.html \{[^}]*internal;[^}]*\}/);
    expect(reglas).toContain('root /var/www/giftcard;');
    expect(reglas).toContain('include /etc/nginx/snippets/giftcard-cloudflare*.conf;');
    // Los 503 de la propia aplicación pasan tal cual.
    expect(reglas).not.toContain('proxy_intercept_errors');
    expect(leer('docker/demo/nginx.conf')).toContain(
      'include /etc/nginx/snippets/giftcard-demo*.conf;',
    );

    const pagina = leer('docker/demo/mantencion.html');
    expect(pagina).toContain(LEYENDA_DE_LA_DEMO);
    expect(pagina).toContain(`a las ${HORA_DEL_REINICIO}, hora de Chile`);
    expect(pagina).toContain('<meta name="robots" content="noindex, nofollow" />');
    // El correo de soporte va en una sola línea, que el despliegue quita si no tiene un correo válido.
    expect(pagina.split('\n').filter((linea) => linea.includes('__CORREO_SOPORTE__'))).toHaveLength(
      1,
    );
    // No carga nada: ni la aplicación ni otro sitio.
    expect(pagina).not.toMatch(/\b(?:src|href)="(?!mailto:)/);
  });
});

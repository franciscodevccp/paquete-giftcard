import { Writable } from 'node:stream';

import { describe, expect, test, vi } from 'vitest';

import { crearCorreoDeConsola } from '@/server/correo/consola';
import { correoEnHtml, escaparHtml, type ContenidoDeCorreo } from '@/server/correo/html';
import { dominioDe, motivoDeBloqueo } from '@/server/correo/limites';
import {
  correoDeAlerta,
  correoDeRecuperacion,
  correoDeResumenDiario,
} from '@/server/correo/plantillas';
import { crearCorreoDeResend } from '@/server/correo/resend';
import { ErrorDeEnvio } from '@/server/correo/tipos';
import { crearRegistro } from '@/server/registro';

/**
 * La biblioteca de Resend, reemplazada: las pruebas nunca llaman al servicio real. Guarda cada envío
 * y responde lo que la prueba fije.
 */
const resend = vi.hoisted(() => ({
  llamadas: [] as { clave: string; correo: unknown; opciones: unknown }[],
  respuesta: { data: { id: 'id-de-resend' }, error: null } as { data: unknown; error: unknown },
}));

vi.mock('resend', () => ({
  Resend: class {
    readonly emails: { send: (correo: unknown, opciones: unknown) => Promise<unknown> };
    constructor(clave: string) {
      this.emails = {
        send: (correo, opciones) => {
          resend.llamadas.push({ clave, correo, opciones });
          return Promise.resolve(resend.respuesta);
        },
      };
    }
  },
}));

/** Registro que guarda sus líneas, para revisar qué se escribió. */
function registroEnMemoria() {
  const lineas: string[] = [];
  const destino = new Writable({
    write(trozo: Buffer, _codificacion, listo) {
      lineas.push(trozo.toString());
      listo();
    },
  });
  return { lineas, registro: crearRegistro({ destino, nivel: 'info' }) };
}

const mensaje = correoDeRecuperacion({
  para: 'rendidora@ejemplo.cl',
  nombre: 'Rendidora de Prueba',
  enlace: 'https://plataforma.ejemplo.cl/restablecer-clave#token=codigo-secreto',
  minutos: 30,
  plataforma: 'Plataforma de gestión de tarjetas Gift Card',
});

describe('B.7 correo de recuperación', () => {
  test('B.7 el correo trae el enlace, su vencimiento y qué hacer si no se pidió', () => {
    expect(mensaje.para).toBe('rendidora@ejemplo.cl');
    expect(mensaje.asunto).toBe(
      'Recuperación de acceso · Plataforma de gestión de tarjetas Gift Card',
    );
    expect(mensaje.texto).toContain('Hola, Rendidora de Prueba:');
    expect(mensaje.texto).toContain(
      'https://plataforma.ejemplo.cl/restablecer-clave#token=codigo-secreto',
    );
    expect(mensaje.texto).toContain('dentro de los próximos 30 minutos. Sirve una sola vez');
    expect(mensaje.texto).toContain('Si usted no pidió este cambio, ignore este mensaje');
  });

  test('BASE la consola muestra el correo solo en desarrollo: en otro ambiente no deja el enlace', async () => {
    const enDesarrollo = registroEnMemoria();
    await crearCorreoDeConsola({ registro: enDesarrollo.registro, mostrarContenido: true }).enviar(
      mensaje,
    );
    expect(enDesarrollo.lineas.join('')).toContain('codigo-secreto');

    // Fuera de desarrollo no envía: responde con un error que no se reintenta, y la bandeja de
    // salida muestra que el correo no salió (T7.3).
    const enLaDemo = registroEnMemoria();
    await expect(
      crearCorreoDeConsola({ registro: enLaDemo.registro, mostrarContenido: false }).enviar(
        mensaje,
      ),
    ).rejects.toMatchObject({ name: 'ErrorDeEnvio', reintentable: false });
    const escrito = enLaDemo.lineas.join('');
    expect(escrito).toContain('Correo sin enviar');
    expect(escrito).toContain('ejemplo.cl');
    expect(escrito).not.toContain('codigo-secreto');
    expect(escrito).not.toContain('rendidora@');
  });
});

const PLATAFORMA = {
  plataforma: 'Plataforma de prueba',
  direccion: 'https://plataforma.ejemplo.cl',
};

describe('O.14 plantillas HTML de los correos', () => {
  const contenido: ContenidoDeCorreo = {
    plataforma: 'Tarjetas & Rendiciones',
    titulo: '<script>alert(1)</script>',
    bloques: [
      { tipo: 'parrafo', texto: 'Texto con "comillas" y \'apóstrofes\'' },
      { tipo: 'boton', texto: 'Ver', enlace: 'https://plataforma.ejemplo.cl/tarjetas/1?a=1&b=2' },
    ],
    pie: ['Pie con <b>marcas</b>'],
  };

  test('O.14 el HTML escapa cada texto variable: un dato nunca se interpreta como HTML', () => {
    expect(escaparHtml(`<a href="x">'y'</a> & z`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;y&#39;&lt;/a&gt; &amp; z',
    );
    const html = correoEnHtml(contenido);
    expect(html).toContain('<html lang="es-CL">');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).toContain('Tarjetas &amp; Rendiciones');
    expect(html).toContain('Texto con &quot;comillas&quot; y &#39;apóstrofes&#39;');
    expect(html).toContain('Pie con &lt;b&gt;marcas&lt;/b&gt;');
    expect(html).toContain('href="https://plataforma.ejemplo.cl/tarjetas/1?a=1&amp;b=2"');
  });

  test('O.14 un correo solo enlaza a direcciones web completas', () => {
    for (const enlace of ['javascript:alert(1)', 'data:text/html,hola', 'file:///etc/passwd']) {
      expect(() =>
        correoEnHtml({ ...contenido, bloques: [{ tipo: 'boton', texto: 'Ver', enlace }] }),
      ).toThrow('Enlace de correo no permitido');
    }
    expect(() =>
      correoEnHtml({
        ...contenido,
        bloques: [{ tipo: 'boton', texto: 'Ver', enlace: '/alertas' }],
      }),
    ).toThrow();
  });

  test('O.14 el correo de una alerta indica el tipo, el registro afectado, la unidad, el plazo y el enlace directo', () => {
    const alerta = {
      tipo: 'Plazo por vencer',
      titulo: 'Plazo de rendición por vencer: GC-2026-000123',
      detalle: 'La fecha límite para rendir la tarjeta GC-2026-000123 es el 20-11-2026.',
      registro: 'Tarjeta GC-2026-000123',
      unidad: 'RF-041 · Residencia Familiar RF-041',
      plazo: '20-11-2026',
      url: '/tarjetas/0193a2b4',
    };
    const mensaje = correoDeAlerta({
      ...PLATAFORMA,
      para: 'directora@ejemplo.cl',
      nombre: 'Directora de prueba',
      recordatorio: false,
      alerta,
    });

    expect(mensaje.para).toBe('directora@ejemplo.cl');
    expect(mensaje.asunto).toBe('Alerta: Plazo de rendición por vencer: GC-2026-000123');
    expect(mensaje.texto.split('\n')).toEqual(
      expect.arrayContaining([
        'Plazo de rendición por vencer: GC-2026-000123',
        'Hola, Directora de prueba:',
        'La plataforma generó esta alerta:',
        'Tipo de alerta: Plazo por vencer',
        'Registro: Tarjeta GC-2026-000123',
        'Unidad: RF-041 · Residencia Familiar RF-041',
        'Plazo: 20-11-2026',
        'La fecha límite para rendir la tarjeta GC-2026-000123 es el 20-11-2026.',
        'Ver en la plataforma: https://plataforma.ejemplo.cl/tarjetas/0193a2b4',
        'Este correo se envió automáticamente: no lo responda.',
      ]),
    );
    expect(mensaje.texto).toContain('https://plataforma.ejemplo.cl/mi-cuenta/notificaciones');
    expect(mensaje.html).toContain('href="https://plataforma.ejemplo.cl/tarjetas/0193a2b4"');
    expect(mensaje.html).toContain(
      'Registro</td><td style="padding:4px 0;vertical-align:top;">Tarjeta GC-2026-000123',
    );

    const recordatorio = correoDeAlerta({
      ...PLATAFORMA,
      para: 'directora@ejemplo.cl',
      nombre: 'Directora de prueba',
      recordatorio: true,
      alerta: { ...alerta, registro: null, plazo: null, url: '/auditoria' },
    });
    expect(recordatorio.asunto).toBe('Recordatorio: Plazo de rendición por vencer: GC-2026-000123');
    expect(recordatorio.texto).toContain('Le recordamos esta alerta, que sigue activa:');
    expect(recordatorio.texto).not.toContain('Registro:');
    expect(recordatorio.texto).not.toContain('Plazo:');
  });

  test('O.14 el resumen diario lista las alertas activas y cuenta las que no caben', () => {
    const alerta = (numero: number) => ({
      titulo: `Tarjeta por vencer: GC-${numero}`,
      detalle: `La tarjeta GC-${numero} vence pronto.`,
      url: `/tarjetas/${numero}`,
    });
    const mensaje = correoDeResumenDiario({
      ...PLATAFORMA,
      para: 'encargado@ejemplo.cl',
      nombre: 'Encargado de prueba',
      fecha: '03-11-2026',
      alertas: [alerta(1), alerta(2)],
      total: 3,
    });

    expect(mensaje.asunto).toBe('Resumen diario de alertas del 03-11-2026: 3 alertas activas');
    expect(mensaje.texto).toContain(
      '- Tarjeta por vencer: GC-1\n  La tarjeta GC-1 vence pronto.\n  https://plataforma.ejemplo.cl/tarjetas/1',
    );
    expect(mensaje.texto).toContain('Y 1 alerta más, en el centro de alertas.');
    expect(mensaje.texto).toContain(
      'Ver el centro de alertas: https://plataforma.ejemplo.cl/alertas',
    );
    expect(mensaje.html).toContain('href="https://plataforma.ejemplo.cl/tarjetas/2"');

    const una = correoDeResumenDiario({
      ...PLATAFORMA,
      para: 'encargado@ejemplo.cl',
      nombre: 'Encargado de prueba',
      fecha: '03-11-2026',
      alertas: [alerta(1)],
      total: 1,
    });
    expect(una.asunto).toBe('Resumen diario de alertas del 03-11-2026: 1 alerta activa');
    expect(una.texto).not.toContain('alerta más');
  });
});

describe('O.14 límites de la DEMO', () => {
  const limites = {
    dominiosPermitidos: ['servicioproteccion.gob.cl', 'aeroconce.cl'],
    topeDiario: 200,
  };

  test('O.14 en la DEMO solo se envía a los dominios permitidos, exactos', () => {
    expect(dominioDe('Persona@ServicioProteccion.GOB.cl ')).toBe('servicioproteccion.gob.cl');
    expect(motivoDeBloqueo('persona@servicioproteccion.gob.cl', limites, 0)).toBeNull();
    const fuera =
      'En la DEMO solo se envían correos a los dominios permitidos: servicioproteccion.gob.cl, aeroconce.cl.';
    for (const para of [
      'persona@gmail.com',
      'persona@sub.servicioproteccion.gob.cl',
      'persona@servicioproteccion.gob.cl.otro.cl',
    ]) {
      expect(motivoDeBloqueo(para, limites, 0)).toBe(fuera);
    }
    expect(motivoDeBloqueo('persona@aeroconce.cl', { ...limites, dominiosPermitidos: [] }, 0)).toBe(
      'En la DEMO no hay dominios permitidos para enviar correos.',
    );
  });

  test('O.14 en la DEMO se envía hasta el tope diario, y fuera de la DEMO no hay límites', () => {
    expect(motivoDeBloqueo('persona@aeroconce.cl', limites, 199)).toBeNull();
    expect(motivoDeBloqueo('persona@aeroconce.cl', limites, 200)).toBe(
      'En la DEMO se envían hasta 200 correos por día, y hoy ya se alcanzó el tope.',
    );
    expect(motivoDeBloqueo('persona@aeroconce.cl', { ...limites, topeDiario: 1500 }, 1500)).toBe(
      'En la DEMO se envían hasta 1.500 correos por día, y hoy ya se alcanzó el tope.',
    );
    expect(motivoDeBloqueo('persona@gmail.com', null, 1_000_000)).toBeNull();
  });
});

describe('O.14 adaptador de Resend', () => {
  const adaptador = crearCorreoDeResend({
    clave: 're_clave_de_prueba',
    remitente: 'Plataforma Gift Card <no-responder@ejemplo.cl>',
  });
  const correo = {
    para: 'persona@ejemplo.cl',
    asunto: 'Asunto de prueba',
    texto: 'Texto de prueba',
    html: '<p>HTML de prueba</p>',
  };

  test('O.14 envía el HTML y el texto con la clave de idempotencia, y devuelve el identificador de Resend', async () => {
    resend.llamadas.length = 0;
    resend.respuesta = { data: { id: 'id-de-resend' }, error: null };

    await expect(adaptador.enviar(correo, { claveDeIdempotencia: 'correo-1' })).resolves.toEqual({
      idProveedor: 'id-de-resend',
    });
    expect(resend.llamadas).toEqual([
      {
        clave: 're_clave_de_prueba',
        correo: {
          from: 'Plataforma Gift Card <no-responder@ejemplo.cl>',
          to: 'persona@ejemplo.cl',
          subject: 'Asunto de prueba',
          text: 'Texto de prueba',
          html: '<p>HTML de prueba</p>',
        },
        opciones: { idempotencyKey: 'correo-1' },
      },
    ]);
  });

  test('O.14 distingue los errores de Resend que se pueden reintentar de los definitivos', async () => {
    const casos = [
      {
        name: 'rate_limit_exceeded',
        statusCode: 429,
        message: 'Too many requests',
        reintentable: true,
      },
      {
        name: 'application_error',
        statusCode: null,
        message: 'Unable to fetch data. The request could not be resolved.',
        reintentable: true,
      },
      {
        name: 'internal_server_error',
        statusCode: 500,
        message: 'Unexpected error',
        reintentable: true,
      },
      {
        name: 'validation_error',
        statusCode: 422,
        message: 'Invalid `to` field',
        reintentable: false,
      },
      {
        name: 'daily_quota_exceeded',
        statusCode: 429,
        message: 'Daily quota exceeded',
        reintentable: false,
      },
    ];
    for (const { reintentable, ...error } of casos) {
      resend.respuesta = { data: null, error };
      const rechazo = adaptador.enviar(correo).catch((causa: unknown) => causa);
      const causa = await rechazo;
      expect(causa).toBeInstanceOf(ErrorDeEnvio);
      expect(causa).toMatchObject({
        reintentable,
        message: `Resend respondió ${error.name}${error.statusCode ? ` (${error.statusCode})` : ''}: ${error.message}`,
      });
    }
  });
});

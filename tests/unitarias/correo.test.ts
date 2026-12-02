import { Writable } from 'node:stream';

import { describe, expect, test } from 'vitest';

import { crearCorreoDeConsola } from '@/server/correo/consola';
import { correoDeRecuperacion } from '@/server/correo/plantillas';
import { crearRegistro } from '@/server/registro';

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

    const enLaDemo = registroEnMemoria();
    await crearCorreoDeConsola({ registro: enLaDemo.registro, mostrarContenido: false }).enviar(
      mensaje,
    );
    const escrito = enLaDemo.lineas.join('');
    expect(escrito).toContain('Correo sin enviar');
    expect(escrito).toContain('ejemplo.cl');
    expect(escrito).not.toContain('codigo-secreto');
    expect(escrito).not.toContain('rendidora@');
  });
});

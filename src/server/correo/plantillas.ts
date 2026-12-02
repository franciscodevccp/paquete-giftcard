import type { MensajeDeCorreo } from './index';

/** Correo con el enlace para crear una nueva contraseña (B.7). */
export function correoDeRecuperacion(datos: {
  para: string;
  nombre: string;
  enlace: string;
  minutos: number;
  plataforma: string;
}): MensajeDeCorreo {
  return {
    para: datos.para,
    asunto: `Recuperación de acceso · ${datos.plataforma}`,
    texto: [
      `Hola, ${datos.nombre}:`,
      '',
      `Recibimos una solicitud para crear una nueva contraseña en la ${datos.plataforma}.`,
      `Use este enlace dentro de los próximos ${datos.minutos} minutos. Sirve una sola vez:`,
      '',
      datos.enlace,
      '',
      'Si usted no pidió este cambio, ignore este mensaje: su contraseña sigue siendo la misma.',
    ].join('\n'),
  };
}

import type { MensajeDeCorreo } from './index';

/**
 * Correo de cada cambio de un ticket de soporte (K.2), a quien lo registró y a su responsable. No
 * lleva el texto de los comentarios ni de las respuestas, que pueden traer datos de la operación:
 * solo el folio, el título, el cambio, el estado, el nivel, el responsable y el enlace al ticket.
 * El asunto es el mismo en todos los correos del ticket, para que el programa de correo los agrupe.
 */
export function correoDeCambioDeTicket(datos: {
  para: string;
  nombre: string;
  folio: string;
  titulo: string;
  cambio: string;
  estado: string;
  nivel: string;
  responsable: string | null;
  enlace: string;
  correoDeSoporte: string;
  plataforma: string;
}): MensajeDeCorreo {
  return {
    para: datos.para,
    asunto: `Ticket ${datos.folio}: ${datos.titulo}`,
    texto: [
      `Hola, ${datos.nombre}:`,
      '',
      datos.cambio,
      '',
      `Ticket: ${datos.folio} · ${datos.titulo}`,
      `Estado: ${datos.estado}`,
      `Nivel: ${datos.nivel}`,
      `Responsable: ${datos.responsable ?? 'Sin asignar'}`,
      '',
      'Vea el detalle y el historial de atención en:',
      datos.enlace,
      '',
      `Este es un aviso automático de la ${datos.plataforma}. Para continuar la atención, ingrese a la plataforma o escriba a la mesa de ayuda, ${datos.correoDeSoporte}.`,
    ].join('\n'),
  };
}

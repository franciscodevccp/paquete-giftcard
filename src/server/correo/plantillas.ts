import { correoEnHtml, correoEnTexto, type ContenidoDeCorreo } from './html';
import type { MensajeDeCorreo } from './tipos';

/**
 * Plantillas de los correos de la plataforma (B.7, O.14). Cada una arma el asunto, la versión HTML y
 * la versión en texto con las piezas de src/server/correo/html.ts. Los correos de alerta solo llevan
 * el tipo de alerta, el registro, el plazo y el enlace: nunca datos de niños, niñas o adolescentes ni
 * adjuntos (docs/08-seguridad.md, sección 6).
 */

/** Datos de la plataforma que llevan todos los correos. */
export type DatosDeLaPlataforma = {
  /** Nombre de la plataforma. */
  plataforma: string;
  /** Dirección pública de la plataforma (`APP_URL`), sin barra final. */
  direccion: string;
};

function mensaje(para: string, asunto: string, contenido: ContenidoDeCorreo): MensajeDeCorreo {
  return { para, asunto, texto: correoEnTexto(contenido), html: correoEnHtml(contenido) };
}

const NO_RESPONDER = 'Este correo se envió automáticamente: no lo responda.';

function pieDeAlertas({ plataforma, direccion }: DatosDeLaPlataforma): string[] {
  return [
    `Recibe este correo porque es destinatario de alertas en la ${plataforma}.`,
    `Para elegir qué alertas recibe por correo, y si las recibe al momento o en un resumen diario, entre a Mi cuenta, «Notificaciones»: ${direccion}/mi-cuenta/notificaciones`,
    NO_RESPONDER,
  ];
}

/** Correo con el enlace para crear una nueva contraseña (B.7). */
export function correoDeRecuperacion(datos: {
  para: string;
  nombre: string;
  enlace: string;
  minutos: number;
  plataforma: string;
}): MensajeDeCorreo {
  return mensaje(datos.para, `Recuperación de acceso · ${datos.plataforma}`, {
    plataforma: datos.plataforma,
    titulo: 'Recuperación de acceso',
    bloques: [
      { tipo: 'parrafo', texto: `Hola, ${datos.nombre}:` },
      {
        tipo: 'parrafo',
        texto: `Recibimos una solicitud para crear una nueva contraseña en la ${datos.plataforma}. Use este enlace dentro de los próximos ${datos.minutos} minutos. Sirve una sola vez:`,
      },
      { tipo: 'boton', texto: 'Crear una nueva contraseña', enlace: datos.enlace },
      {
        tipo: 'parrafo',
        texto:
          'Si usted no pidió este cambio, ignore este mensaje: su contraseña sigue siendo la misma.',
      },
    ],
    pie: [NO_RESPONDER],
  });
}

/** Lo que el correo de una alerta dice de ella. */
export type AlertaDelCorreo = {
  /** Nombre del tipo de alerta, por ejemplo «Tarjeta por vencer». */
  tipo: string;
  titulo: string;
  detalle: string;
  /** Registro afectado, por ejemplo «Tarjeta GC-2026-000123». */
  registro: string | null;
  unidad: string;
  /** Plazo que define la alerta, en dd-mm-aaaa, si tiene uno. */
  plazo: string | null;
  /** Dirección del registro dentro de la plataforma, que empieza con una barra. */
  url: string;
};

/** Correo de una alerta nueva o de su recordatorio (O.14, RN-93, RN-94). */
export function correoDeAlerta(
  datos: DatosDeLaPlataforma & {
    para: string;
    nombre: string;
    alerta: AlertaDelCorreo;
    recordatorio: boolean;
  },
): MensajeDeCorreo {
  const { alerta } = datos;
  return mensaje(
    datos.para,
    `${datos.recordatorio ? 'Recordatorio' : 'Alerta'}: ${alerta.titulo}`,
    {
      plataforma: datos.plataforma,
      titulo: alerta.titulo,
      bloques: [
        { tipo: 'parrafo', texto: `Hola, ${datos.nombre}:` },
        {
          tipo: 'parrafo',
          texto: datos.recordatorio
            ? 'Le recordamos esta alerta, que sigue activa:'
            : 'La plataforma generó esta alerta:',
        },
        {
          tipo: 'datos',
          filas: [
            { etiqueta: 'Tipo de alerta', valor: alerta.tipo },
            ...(alerta.registro ? [{ etiqueta: 'Registro', valor: alerta.registro }] : []),
            { etiqueta: 'Unidad', valor: alerta.unidad },
            ...(alerta.plazo ? [{ etiqueta: 'Plazo', valor: alerta.plazo }] : []),
          ],
        },
        { tipo: 'parrafo', texto: alerta.detalle },
        { tipo: 'boton', texto: 'Ver en la plataforma', enlace: `${datos.direccion}${alerta.url}` },
      ],
      pie: pieDeAlertas(datos),
    },
  );
}

/** Correo del resumen diario de las alertas activas de una persona (O.14). */
export function correoDeResumenDiario(
  datos: DatosDeLaPlataforma & {
    para: string;
    nombre: string;
    fecha: string;
    alertas: readonly { titulo: string; detalle: string; url: string }[];
    total: number;
  },
): MensajeDeCorreo {
  const total = datos.total === 1 ? '1 alerta activa' : `${datos.total} alertas activas`;
  const faltan = datos.total - datos.alertas.length;
  return mensaje(datos.para, `Resumen diario de alertas del ${datos.fecha}: ${total}`, {
    plataforma: datos.plataforma,
    titulo: `Resumen diario de alertas: ${total}`,
    bloques: [
      { tipo: 'parrafo', texto: `Hola, ${datos.nombre}:` },
      {
        tipo: 'parrafo',
        texto: `Estas son sus alertas activas al ${datos.fecha}, de los tipos que eligió recibir en un resumen diario:`,
      },
      {
        tipo: 'lista',
        elementos: datos.alertas.map(({ titulo, detalle, url }) => ({
          titulo,
          detalle,
          enlace: `${datos.direccion}${url}`,
        })),
      },
      ...(faltan > 0
        ? [
            {
              tipo: 'parrafo' as const,
              texto: `Y ${faltan === 1 ? '1 alerta más' : `${faltan} alertas más`}, en el centro de alertas.`,
            },
          ]
        : []),
      { tipo: 'boton', texto: 'Ver el centro de alertas', enlace: `${datos.direccion}/alertas` },
    ],
    pie: pieDeAlertas(datos),
  });
}

/** Correo de prueba de las alertas, que pide la administración en «Correos enviados» (O.14). */
export function correoDeAlertaDePrueba(
  datos: DatosDeLaPlataforma & { para: string; solicitadoPor: string },
): MensajeDeCorreo {
  return mensaje(datos.para, `Alerta de prueba · ${datos.plataforma}`, {
    plataforma: datos.plataforma,
    titulo: 'Alerta de prueba',
    bloques: [
      {
        tipo: 'parrafo',
        texto: `Este es un correo de prueba de las alertas de la ${datos.plataforma}. Lo pidió ${datos.solicitadoPor} desde «Correos enviados», para comprobar que los correos de alerta llegan a esta casilla.`,
      },
      {
        tipo: 'datos',
        filas: [
          { etiqueta: 'Tipo de alerta', valor: 'Alerta de prueba' },
          { etiqueta: 'Registro', valor: 'Ninguno: es una prueba, sin datos reales' },
        ],
      },
      {
        tipo: 'parrafo',
        texto:
          'Un correo de alerta real indica además la unidad, el plazo y el enlace directo al registro.',
      },
      { tipo: 'boton', texto: 'Ver el centro de alertas', enlace: `${datos.direccion}/alertas` },
    ],
    pie: pieDeAlertas(datos),
  });
}

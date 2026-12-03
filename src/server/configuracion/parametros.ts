import { formatearEntero } from '@/lib/formato';

/**
 * Parámetros de la plataforma: tipo, rango y valor inicial (L.1, L.4, J.12;
 * docs/05-reglas-de-negocio.md, sección 11). La base guarda el valor vigente y el servidor copia esta
 * definición al iniciar sin pisar los valores (src/server/configuracion/sincronizar.ts). Se leen con
 * src/server/parametros.ts, en cada uso.
 */

export const MODULOS_DE_PARAMETROS = {
  rendicion: 'Rendición de gastos',
  revision: 'Revisión y aprobación',
  saldos: 'Saldos y reintegros',
  alerta: 'Alertas',
  tarjeta: 'Tarjetas',
  carga: 'Carga masiva',
  documento: 'Documentos',
  seguridad: 'Seguridad',
  soporte: 'Soporte',
  panel: 'Panel de inicio',
  beneficiario: 'Beneficiarios',
} as const satisfies Record<string, string>;

export type ModuloDeParametro = keyof typeof MODULOS_DE_PARAMETROS;

export const TIPOS_DE_PARAMETRO = ['ENTERO', 'BOOLEANO', 'HORA', 'OPCION'] as const;
export type TipoDeParametro = (typeof TIPOS_DE_PARAMETRO)[number];

type Base = {
  modulo: ModuloDeParametro;
  nombre: string;
  descripcion: string;
  /** Falso si se muestra en la plataforma pero no se edita ahí. */
  editable?: false;
};

export type DefinicionEntera = Base & {
  tipo: 'ENTERO';
  inicial: number;
  minimo: number;
  maximo: number;
  /** Unidad en singular y en plural: «día», «días». */
  unidad: readonly [string, string];
};
export type DefinicionBooleana = Base & { tipo: 'BOOLEANO'; inicial: boolean };
export type DefinicionDeHora = Base & { tipo: 'HORA'; inicial: string };
export type DefinicionDeOpcion = Base & {
  tipo: 'OPCION';
  inicial: string;
  opciones: Readonly<Record<string, string>>;
};

export type DefinicionDeParametro =
  DefinicionEntera | DefinicionBooleana | DefinicionDeHora | DefinicionDeOpcion;

const DIAS = ['día', 'días'] as const;
const MINUTOS = ['minuto', 'minutos'] as const;

/** Los parámetros, en el orden de la pantalla. Nombres y rangos: supuestos de T1.7 (docs/05). */
export const PARAMETROS = {
  'rendicion.plazo_dias': {
    tipo: 'ENTERO',
    modulo: 'rendicion',
    nombre: 'Plazo para rendir',
    descripcion: 'Días corridos para rendir desde la entrega de la tarjeta.',
    inicial: 30,
    minimo: 1,
    maximo: 365,
    unidad: DIAS,
  },
  'rendicion.aviso_anticipacion_dias': {
    tipo: 'ENTERO',
    modulo: 'rendicion',
    nombre: 'Aviso antes del plazo',
    descripcion: 'Días antes de la fecha límite en que se avisa que el plazo para rendir vence.',
    inicial: 5,
    minimo: 1,
    maximo: 90,
    unidad: DIAS,
  },
  'rendicion.permite_parcial': {
    tipo: 'BOOLEANO',
    modulo: 'rendicion',
    nombre: 'Rendiciones parciales',
    descripcion: 'Permite rendir una tarjeta en varias rendiciones.',
    inicial: true,
  },
  'rendicion.exige_respaldo_por_gasto': {
    tipo: 'BOOLEANO',
    modulo: 'rendicion',
    nombre: 'Respaldo por gasto',
    descripcion: 'Cada gasto debe tener al menos un respaldo para enviar la rendición.',
    inicial: true,
  },
  'revision.permite_mismo_aprobador_en_niveles': {
    tipo: 'BOOLEANO',
    modulo: 'revision',
    nombre: 'Mismo aprobador en dos niveles',
    descripcion: 'Una misma persona puede aprobar dos niveles de una rendición.',
    inicial: false,
  },
  'saldos.exige_respaldo': {
    tipo: 'BOOLEANO',
    modulo: 'saldos',
    nombre: 'Respaldo de reintegros y devoluciones',
    descripcion: 'Los reintegros y las devoluciones de fondos exigen un respaldo.',
    inicial: true,
  },
  'alerta.rendicion_pendiente_dias': {
    tipo: 'ENTERO',
    modulo: 'alerta',
    nombre: 'Rendición pendiente',
    descripcion: 'Días desde la entrega sin una rendición enviada que generan la alerta.',
    inicial: 15,
    minimo: 1,
    maximo: 90,
    unidad: DIAS,
  },
  'alerta.saldo_por_recuperar_dias': {
    tipo: 'ENTERO',
    modulo: 'alerta',
    nombre: 'Saldo por recuperar',
    descripcion: 'Días con saldo por recuperar que generan la alerta.',
    inicial: 10,
    minimo: 1,
    maximo: 90,
    unidad: DIAS,
  },
  'alerta.devolucion_pendiente_dias': {
    tipo: 'ENTERO',
    modulo: 'alerta',
    nombre: 'Devolución pendiente',
    descripcion: 'Días de un gasto rechazado sin devolución que generan la alerta.',
    inicial: 10,
    minimo: 1,
    maximo: 90,
    unidad: DIAS,
  },
  'alerta.observacion_sin_subsanar_dias': {
    tipo: 'ENTERO',
    modulo: 'alerta',
    nombre: 'Observación sin subsanar',
    descripcion: 'Días de una rendición observada que generan la alerta.',
    inicial: 5,
    minimo: 1,
    maximo: 90,
    unidad: DIAS,
  },
  'alerta.revision_pendiente_dias': {
    tipo: 'ENTERO',
    modulo: 'alerta',
    nombre: 'Revisión pendiente',
    descripcion: 'Días de una rendición en un mismo nivel de revisión que generan la alerta.',
    inicial: 5,
    minimo: 1,
    maximo: 90,
    unidad: DIAS,
  },
  'alerta.recordatorio_cada_dias': {
    tipo: 'ENTERO',
    modulo: 'alerta',
    nombre: 'Recordatorio de alertas',
    descripcion: 'Cada cuántos días se recuerda una alerta que sigue activa.',
    inicial: 3,
    minimo: 1,
    maximo: 30,
    unidad: DIAS,
  },
  'tarjeta.aviso_vencimiento_dias': {
    tipo: 'ENTERO',
    modulo: 'tarjeta',
    nombre: 'Aviso de vencimiento de tarjeta',
    descripcion: 'Días antes del vencimiento de una tarjeta con saldo en que se avisa.',
    inicial: 30,
    minimo: 1,
    maximo: 365,
    unidad: DIAS,
  },
  'carga.max_filas': {
    tipo: 'ENTERO',
    modulo: 'carga',
    nombre: 'Filas por carga masiva',
    descripcion:
      'Filas que admite un archivo de carga masiva. El tope es el volumen medido dentro del plazo de la carga.',
    inicial: 5000,
    minimo: 1,
    maximo: 5000,
    unidad: ['fila', 'filas'],
  },
  'documento.tamano_max_mb': {
    tipo: 'ENTERO',
    modulo: 'documento',
    nombre: 'Tamaño máximo de un documento',
    descripcion: 'Tamaño máximo de cada archivo de respaldo.',
    inicial: 10,
    minimo: 1,
    maximo: 20,
    unidad: ['MB', 'MB'],
  },
  'seguridad.intentos_fallidos_max': {
    tipo: 'ENTERO',
    modulo: 'seguridad',
    nombre: 'Intentos fallidos antes del bloqueo',
    descripcion: 'Ingresos fallidos seguidos que bloquean la cuenta por un tiempo.',
    inicial: 5,
    minimo: 3,
    maximo: 10,
    unidad: ['intento', 'intentos'],
  },
  'seguridad.bloqueo_minutos': {
    tipo: 'ENTERO',
    modulo: 'seguridad',
    nombre: 'Duración del bloqueo',
    descripcion: 'Minutos que dura el bloqueo por intentos fallidos.',
    inicial: 15,
    minimo: 5,
    maximo: 1440,
    unidad: MINUTOS,
  },
  'seguridad.sesion_inactividad_minutos': {
    tipo: 'ENTERO',
    modulo: 'seguridad',
    nombre: 'Cierre por inactividad',
    descripcion: 'Minutos sin actividad que cierran la sesión.',
    inicial: 30,
    minimo: 5,
    maximo: 480,
    unidad: MINUTOS,
  },
  'seguridad.clave_largo_minimo': {
    tipo: 'ENTERO',
    modulo: 'seguridad',
    nombre: 'Largo mínimo de la contraseña',
    descripcion: 'Caracteres que debe tener, como mínimo, una contraseña nueva.',
    inicial: 12,
    minimo: 12,
    maximo: 64,
    unidad: ['carácter', 'caracteres'],
  },
  'soporte.horario_inicio': {
    tipo: 'HORA',
    modulo: 'soporte',
    nombre: 'Inicio del horario de soporte',
    descripcion: 'Hora en que empiezan las horas hábiles de soporte, de lunes a viernes.',
    inicial: '09:00',
  },
  'soporte.horario_fin': {
    tipo: 'HORA',
    modulo: 'soporte',
    nombre: 'Fin del horario de soporte',
    descripcion: 'Hora en que terminan las horas hábiles de soporte, de lunes a viernes.',
    inicial: '18:00',
  },
  'panel.refresco_segundos': {
    tipo: 'ENTERO',
    modulo: 'panel',
    nombre: 'Actualización del panel',
    descripcion: 'Cada cuántos segundos se actualizan los indicadores del panel.',
    inicial: 30,
    minimo: 10,
    maximo: 300,
    unidad: ['segundo', 'segundos'],
  },
  'beneficiario.modo': {
    tipo: 'OPCION',
    modulo: 'beneficiario',
    nombre: 'Datos del beneficiario',
    descripcion:
      'Qué datos del beneficiario se guardan. Guardar más que un código exige cambiar el modelo de datos y los permisos (supuesto S-02).',
    inicial: 'CODIGO',
    opciones: { CODIGO: 'Solo un código interno, sin nombre ni RUN' },
    editable: false,
  },
} as const satisfies Record<string, DefinicionDeParametro>;

export type ClaveDeParametro = keyof typeof PARAMETROS;

/** Valor de un parámetro según su tipo. */
export type ValorDeParametro<K extends ClaveDeParametro> =
  (typeof PARAMETROS)[K]['tipo'] extends 'ENTERO'
    ? number
    : (typeof PARAMETROS)[K]['tipo'] extends 'BOOLEANO'
      ? boolean
      : string;

export const CLAVES_DE_PARAMETRO = Object.keys(PARAMETROS) as ClaveDeParametro[];

/** Definición de un parámetro por su clave, o undefined si el código ya no lo define. */
export function definicionDeParametro(clave: string): DefinicionDeParametro | undefined {
  return Object.hasOwn(PARAMETROS, clave) ? PARAMETROS[clave as ClaveDeParametro] : undefined;
}

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Un entero con o sin separador de miles: «5000» o «5.000». */
const ENTERO = /^(\d+|\d{1,3}(\.\d{3})+)$/;

/** Valor guardado en la base que se puede usar: del tipo del parámetro y dentro de su rango. */
export function esValorValido(definicion: DefinicionDeParametro, valor: unknown): boolean {
  switch (definicion.tipo) {
    case 'ENTERO':
      return (
        typeof valor === 'number' &&
        Number.isInteger(valor) &&
        valor >= definicion.minimo &&
        valor <= definicion.maximo
      );
    case 'BOOLEANO':
      return typeof valor === 'boolean';
    case 'HORA':
      return typeof valor === 'string' && HORA.test(valor);
    case 'OPCION':
      return typeof valor === 'string' && Object.hasOwn(definicion.opciones, valor);
  }
}

/** Texto de una cantidad con su unidad: «1 día», «5.000 filas». */
function cantidad(numero: number, [singular, plural]: readonly [string, string]): string {
  return `${formatearEntero(numero)} ${numero === 1 ? singular : plural}`;
}

/** Rango permitido, en palabras. */
export function textoDelRango(definicion: DefinicionDeParametro): string {
  switch (definicion.tipo) {
    case 'ENTERO':
      return `Número entero, de ${formatearEntero(definicion.minimo)} a ${cantidad(definicion.maximo, definicion.unidad)}.`;
    case 'BOOLEANO':
      return 'Sí o no.';
    case 'HORA':
      return 'Hora en formato HH:MM, de 00:00 a 23:59.';
    case 'OPCION':
      return `Una de estas opciones: ${Object.values(definicion.opciones).join('; ')}.`;
  }
}

/** Valor como se muestra: «30 días», «Sí», «09:00». */
export function textoDelValor(definicion: DefinicionDeParametro, valor: unknown): string {
  if (!esValorValido(definicion, valor)) return '(valor no válido)';
  switch (definicion.tipo) {
    case 'ENTERO':
      return cantidad(valor as number, definicion.unidad);
    case 'BOOLEANO':
      return valor ? 'Sí' : 'No';
    case 'HORA':
      return valor as string;
    case 'OPCION':
      return definicion.opciones[valor as string] ?? (valor as string);
  }
}

/** Valor como lo escribe el formulario: «5000», «si», «09:00». */
export function valorEnElFormulario(definicion: DefinicionDeParametro, valor: unknown): string {
  if (definicion.tipo === 'BOOLEANO') return valor === true ? 'si' : 'no';
  return typeof valor === 'number' || typeof valor === 'string' ? String(valor) : '';
}

/** Lee el valor que escribió el usuario. Devuelve el valor o el error para mostrar junto al campo. */
export function leerValorEscrito(
  definicion: DefinicionDeParametro,
  texto: string,
): { valor: number | boolean | string } | { error: string } {
  const limpio = texto.trim();
  switch (definicion.tipo) {
    case 'ENTERO': {
      if (!ENTERO.test(limpio)) return { error: 'Ingrese un número entero, sin decimales.' };
      const numero = Number(limpio.replaceAll('.', ''));
      if (numero < definicion.minimo || numero > definicion.maximo) {
        return {
          error: `Ingrese un valor de ${formatearEntero(definicion.minimo)} a ${cantidad(definicion.maximo, definicion.unidad)}.`,
        };
      }
      return { valor: numero };
    }
    case 'BOOLEANO':
      if (limpio === 'si') return { valor: true };
      if (limpio === 'no') return { valor: false };
      return { error: 'Elija sí o no.' };
    case 'HORA':
      return HORA.test(limpio)
        ? { valor: limpio }
        : { error: 'Ingrese una hora en formato HH:MM, por ejemplo 09:00.' };
    case 'OPCION':
      return Object.hasOwn(definicion.opciones, limpio)
        ? { valor: limpio }
        : { error: 'Elija una de las opciones.' };
  }
}

/** Lee el valor de un parámetro de un conjunto ya leído. */
export type LectorDeValores = <K extends ClaveDeParametro>(clave: K) => ValorDeParametro<K>;

/** Reglas que unen dos parámetros: se revisan al cambiar cualquiera de ellos. */
export const REGLAS_ENTRE_PARAMETROS: readonly {
  claves: readonly ClaveDeParametro[];
  cumple: (valor: LectorDeValores) => boolean;
  mensaje: string;
}[] = [
  {
    claves: ['rendicion.aviso_anticipacion_dias', 'rendicion.plazo_dias'],
    cumple: (valor) => valor('rendicion.aviso_anticipacion_dias') < valor('rendicion.plazo_dias'),
    mensaje: 'El aviso antes del plazo debe ser menor que el plazo para rendir.',
  },
  {
    claves: ['soporte.horario_inicio', 'soporte.horario_fin'],
    // Las horas «HH:MM» se comparan como texto.
    cumple: (valor) => valor('soporte.horario_inicio') < valor('soporte.horario_fin'),
    mensaje: 'El inicio del horario de soporte debe ser anterior a su fin.',
  },
];

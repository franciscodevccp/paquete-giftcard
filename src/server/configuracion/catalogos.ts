import type { EstadoDeTarjeta } from './estados';

/**
 * Catálogos de la plataforma y sus valores iniciales (L.4; docs/04-modelo-de-datos.md, sección 10).
 * Cada catálogo lo usa un módulo, así que el administrador no los crea: agrega valores, los renombra,
 * los ordena, los desactiva y los reactiva. El servidor copia esta definición a la base al iniciar
 * (src/server/configuracion/sincronizar.ts) y nunca pisa lo que cambió el administrador.
 */

export type ValorInicial = {
  codigo: string;
  nombre: string;
  /** La plataforma usa este valor por su código: se renombra, pero no se desactiva. */
  esSistema?: true;
  /** En los subestados, el estado de la tarjeta al que pertenece. */
  estado?: EstadoDeTarjeta;
};

export type DefinicionDeCatalogo = {
  clave: string;
  nombre: string;
  descripcion: string;
  /** Puede quedar sin valores activos: sus registros no lo exigen. */
  opcional?: true;
  /** Cada valor pertenece a un estado de la tarjeta (los subestados). */
  porEstadoDeTarjeta?: true;
  valores: readonly ValorInicial[];
};

export const CATALOGOS = [
  {
    clave: 'FINALIDAD_ASIGNACION',
    nombre: 'Finalidades de asignación',
    descripcion: 'Finalidad o motivo de una asignación de tarjetas (D.4).',
    valores: [
      { codigo: 'ALIMENTACION', nombre: 'Alimentación' },
      { codigo: 'VESTUARIO', nombre: 'Vestuario' },
      { codigo: 'CALZADO', nombre: 'Calzado' },
      { codigo: 'ASEO_PERSONAL', nombre: 'Aseo personal' },
      { codigo: 'OTRO', nombre: 'Otro' },
    ],
  },
  {
    clave: 'CATEGORIA_GASTO',
    nombre: 'Categorías de gasto',
    descripcion: 'Clasificación de cada gasto de una rendición.',
    valores: [
      { codigo: 'ALIMENTACION', nombre: 'Alimentación' },
      { codigo: 'VESTUARIO', nombre: 'Vestuario' },
      { codigo: 'CALZADO', nombre: 'Calzado' },
      { codigo: 'ASEO_PERSONAL', nombre: 'Aseo personal' },
      { codigo: 'OTRO', nombre: 'Otro' },
    ],
  },
  {
    clave: 'MOTIVO_OBSERVACION',
    nombre: 'Motivos de observación',
    descripcion: 'Motivos para observar un gasto en la revisión (G.3).',
    valores: [
      { codigo: 'RESPALDO_ILEGIBLE', nombre: 'Respaldo ilegible' },
      { codigo: 'FALTA_RESPALDO', nombre: 'Falta el respaldo' },
      { codigo: 'MONTO_NO_COINCIDE', nombre: 'El monto no coincide con el respaldo' },
      { codigo: 'FECHA_FUERA_DE_PERIODO', nombre: 'Fecha fuera del período' },
      { codigo: 'NO_CORRESPONDE', nombre: 'El gasto no corresponde a la finalidad' },
      { codigo: 'OTRO', nombre: 'Otro' },
    ],
  },
  {
    clave: 'MOTIVO_RECHAZO',
    nombre: 'Motivos de rechazo',
    descripcion: 'Motivos para rechazar un gasto o una rendición (G.4).',
    valores: [
      { codigo: 'NO_CORRESPONDE', nombre: 'El gasto no corresponde a la finalidad' },
      { codigo: 'DOCUMENTO_NO_VALIDO', nombre: 'Documento no válido' },
      { codigo: 'DUPLICADO', nombre: 'Gasto duplicado' },
      { codigo: 'SIN_RESPALDO', nombre: 'Sin respaldo' },
      { codigo: 'OTRO', nombre: 'Otro' },
    ],
  },
  {
    clave: 'MOTIVO_REINTEGRO',
    nombre: 'Motivos de reintegro',
    descripcion: 'Motivos de un reintegro del saldo no utilizado (F.3).',
    valores: [
      { codigo: 'SALDO_NO_UTILIZADO', nombre: 'Saldo no utilizado' },
      { codigo: 'TERMINO_DE_LA_FINALIDAD', nombre: 'Término de la finalidad' },
      { codigo: 'OTRO', nombre: 'Otro' },
    ],
  },
  {
    clave: 'MOTIVO_DEVOLUCION',
    nombre: 'Motivos de devolución de fondos',
    descripcion: 'Motivos de una devolución de fondos (F.4).',
    valores: [
      { codigo: 'GASTO_RECHAZADO', nombre: 'Gasto rechazado' },
      { codigo: 'GASTO_SIN_RESPALDO', nombre: 'Gasto sin respaldo' },
      { codigo: 'OTRO', nombre: 'Otro' },
    ],
  },
  {
    clave: 'MOTIVO_REEMISION',
    nombre: 'Motivos de reemisión',
    descripcion: 'Motivos para reemitir una tarjeta (F.5).',
    valores: [
      { codigo: 'EXTRAVIO', nombre: 'Extravío' },
      { codigo: 'ROBO', nombre: 'Robo' },
      { codigo: 'DETERIORO', nombre: 'Deterioro' },
      { codigo: 'VENCIMIENTO', nombre: 'Vencimiento' },
      { codigo: 'OTRO', nombre: 'Otro' },
    ],
  },
  {
    clave: 'MOTIVO_ANULACION',
    nombre: 'Motivos de anulación',
    descripcion: 'Motivos para anular una tarjeta (C.8).',
    valores: [
      { codigo: 'ERROR_DE_REGISTRO', nombre: 'Error de registro' },
      { codigo: 'TARJETA_DEFECTUOSA', nombre: 'Tarjeta defectuosa' },
      { codigo: 'OTRO', nombre: 'Otro' },
    ],
  },
  {
    clave: 'MOTIVO_ANULACION_ASIGNACION',
    nombre: 'Motivos de anulación de asignación',
    descripcion: 'Motivos para anular una asignación sin gastos (RN-08, RN-33).',
    valores: [
      { codigo: 'ERROR_EN_LA_ASIGNACION', nombre: 'Error en la asignación' },
      { codigo: 'CAMBIO_DE_RESPONSABLE', nombre: 'Cambio de responsable' },
      { codigo: 'CAMBIO_DE_FINALIDAD', nombre: 'Cambio de finalidad' },
      { codigo: 'OTRO', nombre: 'Otro' },
    ],
  },
  {
    clave: 'MOTIVO_BLOQUEO',
    nombre: 'Motivos de bloqueo',
    descripcion: 'Motivos para bloquear una tarjeta (C.8).',
    valores: [
      { codigo: 'EXTRAVIO', nombre: 'Extravío' },
      { codigo: 'ROBO', nombre: 'Robo' },
      { codigo: 'REVISION_ADMINISTRATIVA', nombre: 'Revisión administrativa' },
      { codigo: 'OTRO', nombre: 'Otro' },
    ],
  },
  {
    clave: 'MEDIO_REINTEGRO',
    nombre: 'Medios de reintegro',
    descripcion: 'Cómo se reintegra o se devuelve el dinero (F.3, F.4).',
    valores: [
      { codigo: 'DEPOSITO', nombre: 'Depósito' },
      { codigo: 'TRANSFERENCIA', nombre: 'Transferencia' },
      { codigo: 'DEVOLUCION_DE_TARJETA', nombre: 'Devolución de la tarjeta' },
      { codigo: 'OTRO', nombre: 'Otro' },
    ],
  },
  {
    clave: 'TIPO_DOCUMENTAL',
    nombre: 'Tipos de documento',
    descripcion: 'Clasificación de los respaldos y de los documentos del repositorio (E.5, I.6).',
    valores: [
      { codigo: 'BOLETA', nombre: 'Boleta' },
      { codigo: 'FACTURA', nombre: 'Factura' },
      { codigo: 'COMPROBANTE', nombre: 'Comprobante', esSistema: true },
      { codigo: 'OTRO_ANTECEDENTE', nombre: 'Otro antecedente' },
      { codigo: 'ACTA', nombre: 'Acta', esSistema: true },
      { codigo: 'ARCHIVO_DE_CARGA', nombre: 'Archivo de carga', esSistema: true },
      { codigo: 'ADJUNTO_DE_TICKET', nombre: 'Adjunto de ticket', esSistema: true },
    ],
  },
  {
    clave: 'SUBESTADO_TARJETA',
    nombre: 'Subestados de tarjeta',
    descripcion:
      'Clasificación adicional dentro de un estado de la tarjeta. Clasifica; no cambia la lógica (L.4).',
    opcional: true,
    porEstadoDeTarjeta: true,
    valores: [
      { codigo: 'EN_TRANSITO', nombre: 'En tránsito', estado: 'DISPONIBLE' },
      { codigo: 'EXTRAVIADA', nombre: 'Extraviada', estado: 'BLOQUEADA' },
      { codigo: 'ROBADA', nombre: 'Robada', estado: 'BLOQUEADA' },
      { codigo: 'DANADA', nombre: 'Dañada', estado: 'BLOQUEADA' },
    ],
  },
  {
    clave: 'CATEGORIA_TICKET',
    nombre: 'Categorías de ticket',
    descripcion: 'Clasificación de las incidencias de soporte (K.4).',
    valores: [
      { codigo: 'ACCESO', nombre: 'Problema de acceso' },
      { codigo: 'ERROR', nombre: 'Error de la plataforma' },
      { codigo: 'CONSULTA', nombre: 'Consulta de uso' },
      { codigo: 'SOLICITUD_DE_CAMBIO', nombre: 'Solicitud de cambio' },
      { codigo: 'OTRO', nombre: 'Otro' },
    ],
  },
] as const satisfies readonly DefinicionDeCatalogo[];

export type ClaveDeCatalogo = (typeof CATALOGOS)[number]['clave'];

/** Separación entre los valores iniciales: deja espacio para ubicar uno nuevo entre dos. */
export const PASO_DE_ORDEN = 10;

const POR_CLAVE = new Map<string, DefinicionDeCatalogo>(
  CATALOGOS.map((catalogo) => [catalogo.clave, catalogo]),
);

/** Definición de un catálogo por su clave, o undefined si el código ya no lo define. */
export function definicionDeCatalogo(clave: string): DefinicionDeCatalogo | undefined {
  return POR_CLAVE.get(clave);
}

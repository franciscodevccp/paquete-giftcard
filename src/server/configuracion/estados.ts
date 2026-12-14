import type { EntidadConEstado, TonoDeEstado } from '@/lib/estados';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';

/**
 * Estados de cada entidad y transiciones de la tarjeta, con sus valores iniciales (L.4, C.8;
 * docs/04-modelo-de-datos.md, sección 10, y docs/05-reglas-de-negocio.md, sección 1). Los códigos
 * son los de los `enum` de docs/04. El servidor copia esta definición a la base al iniciar
 * (src/server/configuracion/sincronizar.ts); después, la etiqueta, el color y la descripción de cada
 * estado, y si una transición manual está habilitada, los cambia el administrador.
 */

export type EstadoInicial = {
  codigo: string;
  etiqueta: string;
  color: TonoDeEstado;
  descripcion: string;
};

/** Estados de cada entidad, en el orden en que se muestran. Las etiquetas usan las palabras de las bases. */
export const ESTADOS_INICIALES = {
  TARJETA: [
    {
      codigo: 'DISPONIBLE',
      etiqueta: 'Disponible',
      color: 'exito',
      descripcion: 'Registrada y en custodia de una unidad, sin asignar.',
    },
    {
      codigo: 'ASIGNADA',
      etiqueta: 'Asignada',
      color: 'informacion',
      descripcion: 'Asignada a un centro de responsabilidad y a un responsable.',
    },
    {
      codigo: 'RENDIDA',
      etiqueta: 'Rendida',
      color: 'informacion',
      descripcion: 'Su rendición final fue resuelta.',
    },
    {
      codigo: 'ANULADA',
      etiqueta: 'Anulada',
      color: 'neutro',
      descripcion: 'Dejada sin efecto por error de registro u otro motivo.',
    },
    {
      codigo: 'BLOQUEADA',
      etiqueta: 'Bloqueada',
      color: 'peligro',
      descripcion: 'Suspendida temporalmente por extravío, robo o revisión.',
    },
    {
      codigo: 'REINTEGRADA',
      etiqueta: 'Reintegrada',
      color: 'informacion',
      descripcion: 'Su saldo no utilizado fue reintegrado.',
    },
    {
      codigo: 'VENCIDA',
      etiqueta: 'Vencida',
      color: 'advertencia',
      descripcion: 'Pasó su fecha de vencimiento.',
    },
    {
      codigo: 'REEMITIDA',
      etiqueta: 'Reemitida',
      color: 'neutro',
      descripcion: 'Fue reemplazada por una tarjeta nueva.',
    },
    {
      codigo: 'CERRADA',
      etiqueta: 'Cerrada',
      color: 'neutro',
      descripcion: 'Cierre definitivo: sin rendiciones abiertas ni saldos por recuperar.',
    },
  ],
  ASIGNACION: [
    {
      codigo: 'EMITIDA',
      etiqueta: 'Emitida',
      color: 'advertencia',
      descripcion: 'Asignación registrada, con su comprobante, a la espera de la entrega.',
    },
    {
      codigo: 'ENTREGADA',
      etiqueta: 'Entregada',
      color: 'informacion',
      descripcion: 'Las tarjetas se entregaron al responsable.',
    },
    {
      codigo: 'RECIBIDA',
      etiqueta: 'Recibida',
      color: 'exito',
      descripcion: 'El responsable confirmó en la plataforma que recibió las tarjetas.',
    },
    {
      codigo: 'ANULADA',
      etiqueta: 'Anulada',
      color: 'neutro',
      descripcion: 'Dejada sin efecto: sus tarjetas volvieron a estar disponibles.',
    },
  ],
  RENDICION: [
    {
      codigo: 'BORRADOR',
      etiqueta: 'Borrador',
      color: 'neutro',
      descripcion: 'Se están registrando gastos y respaldos.',
    },
    {
      codigo: 'EN_REVISION',
      etiqueta: 'En revisión',
      color: 'informacion',
      descripcion: 'Enviada: la tiene el nivel de revisión que corresponde.',
    },
    {
      codigo: 'OBSERVADA',
      etiqueta: 'Observada',
      color: 'advertencia',
      descripcion: 'Devuelta al responsable para corregirla.',
    },
    {
      codigo: 'ACEPTADA',
      etiqueta: 'Aceptada',
      color: 'exito',
      descripcion: 'Aprobada en el último nivel.',
    },
    {
      codigo: 'RECHAZADA',
      etiqueta: 'Rechazada',
      color: 'peligro',
      descripcion: 'Rechazada completa.',
    },
    {
      codigo: 'ANULADA',
      etiqueta: 'Anulada',
      color: 'neutro',
      descripcion: 'Borrador descartado.',
    },
  ],
  GASTO: [
    {
      codigo: 'REGISTRADO',
      etiqueta: 'Registrado',
      color: 'neutro',
      descripcion: 'Registrado en una rendición que todavía no se envía.',
    },
    {
      codigo: 'EN_REVISION',
      etiqueta: 'En revisión',
      color: 'informacion',
      descripcion: 'Su rendición está en revisión.',
    },
    {
      codigo: 'ACEPTADO',
      etiqueta: 'Aceptado',
      color: 'exito',
      descripcion: 'Aceptado por quien revisa.',
    },
    {
      codigo: 'OBSERVADO',
      etiqueta: 'Observado',
      color: 'advertencia',
      descripcion: 'Observado: el responsable debe corregirlo o explicarlo.',
    },
    {
      codigo: 'RECHAZADO',
      etiqueta: 'Rechazado',
      color: 'peligro',
      descripcion: 'Rechazado: su monto queda pendiente de devolución.',
    },
    {
      codigo: 'ANULADO',
      etiqueta: 'Anulado',
      color: 'neutro',
      descripcion: 'Quitado de la rendición mientras estaba en borrador.',
    },
  ],
  TICKET: [
    {
      codigo: 'ABIERTO',
      etiqueta: 'Abierto',
      color: 'advertencia',
      descripcion: 'Registrado, sin atención todavía.',
    },
    {
      codigo: 'EN_ATENCION',
      etiqueta: 'En atención',
      color: 'informacion',
      descripcion: 'Soporte lo está atendiendo.',
    },
    {
      codigo: 'EN_ESPERA_USUARIO',
      etiqueta: 'En espera del usuario',
      color: 'neutro',
      descripcion: 'Soporte espera una respuesta de quien lo registró.',
    },
    {
      codigo: 'RESUELTO',
      etiqueta: 'Resuelto',
      color: 'exito',
      descripcion: 'Soporte registró la solución.',
    },
    {
      codigo: 'CERRADO',
      etiqueta: 'Cerrado',
      color: 'neutro',
      descripcion: 'Cerrado definitivamente.',
    },
  ],
} as const satisfies Record<EntidadConEstado, readonly EstadoInicial[]>;

export type EstadoDeTarjeta = (typeof ESTADOS_INICIALES.TARJETA)[number]['codigo'];

/** Códigos de los estados de la tarjeta, en orden. */
export const ESTADOS_DE_TARJETA = ESTADOS_INICIALES.TARJETA.map(({ codigo }) => codigo);

/** Códigos de los estados de la asignación, en orden (T3.2). */
export const ESTADOS_DE_ASIGNACION = ESTADOS_INICIALES.ASIGNACION.map(({ codigo }) => codigo);

/** Códigos de los estados de la rendición, en orden (T4.2). */
export const ESTADOS_DE_RENDICION = ESTADOS_INICIALES.RENDICION.map(({ codigo }) => codigo);

/** Códigos de los estados del gasto, en orden (T4.5). */
export const ESTADOS_DE_GASTO = ESTADOS_INICIALES.GASTO.map(({ codigo }) => codigo);

export type TransicionInicial = {
  /** Regla de docs/05, sección 1.2. */
  regla: string;
  desde: EstadoDeTarjeta;
  hacia: EstadoDeTarjeta;
  /** Acción que la produce, como se ve en la pantalla. */
  accion: string;
  /** Permiso que exige. Vacío en las automáticas. */
  permisoClave: ClaveDePermiso | null;
  /** La hace la plataforma: siempre está habilitada, y la plataforma registra su motivo. */
  automatica?: true;
  /** La regla exige motivo: siempre lo pide. Lo llevan todas las manuales (C.8). */
  motivoObligatorio?: true;
};

/**
 * Transiciones de la tarjeta (docs/05, sección 1.2), una por cada par de estados. Toda transición
 * manual exige motivo (C.8): lo indica quien hace el cambio y, en la asignación, es su finalidad
 * (D.4). En las automáticas, lo registra la plataforma.
 */
export const TRANSICIONES_DE_TARJETA: readonly TransicionInicial[] = [
  {
    regla: 'RN-02',
    desde: 'DISPONIBLE',
    hacia: 'ASIGNADA',
    accion: 'Crear asignación',
    permisoClave: 'asignaciones.crear',
    motivoObligatorio: true,
  },
  {
    regla: 'RN-03',
    desde: 'DISPONIBLE',
    hacia: 'ANULADA',
    accion: 'Anular',
    permisoClave: 'tarjetas.cambiar_estado',
    motivoObligatorio: true,
  },
  {
    regla: 'RN-04',
    desde: 'DISPONIBLE',
    hacia: 'BLOQUEADA',
    accion: 'Bloquear',
    permisoClave: 'tarjetas.cambiar_estado',
    motivoObligatorio: true,
  },
  {
    regla: 'RN-04',
    desde: 'ASIGNADA',
    hacia: 'BLOQUEADA',
    accion: 'Bloquear',
    permisoClave: 'tarjetas.cambiar_estado',
    motivoObligatorio: true,
  },
  {
    regla: 'RN-05',
    desde: 'BLOQUEADA',
    hacia: 'DISPONIBLE',
    accion: 'Desbloquear',
    permisoClave: 'tarjetas.cambiar_estado',
    motivoObligatorio: true,
  },
  {
    regla: 'RN-05',
    desde: 'BLOQUEADA',
    hacia: 'ASIGNADA',
    accion: 'Desbloquear',
    permisoClave: 'tarjetas.cambiar_estado',
    motivoObligatorio: true,
  },
  {
    regla: 'RN-06',
    desde: 'BLOQUEADA',
    hacia: 'ANULADA',
    accion: 'Anular',
    permisoClave: 'tarjetas.cambiar_estado',
    motivoObligatorio: true,
  },
  {
    regla: 'RN-07',
    desde: 'DISPONIBLE',
    hacia: 'VENCIDA',
    accion: 'Vencimiento (tarea diaria)',
    permisoClave: null,
    automatica: true,
  },
  {
    regla: 'RN-07',
    desde: 'ASIGNADA',
    hacia: 'VENCIDA',
    accion: 'Vencimiento (tarea diaria)',
    permisoClave: null,
    automatica: true,
  },
  {
    regla: 'RN-07',
    desde: 'BLOQUEADA',
    hacia: 'VENCIDA',
    accion: 'Vencimiento (tarea diaria)',
    permisoClave: null,
    automatica: true,
  },
  {
    regla: 'RN-08',
    desde: 'ASIGNADA',
    hacia: 'DISPONIBLE',
    accion: 'Anular asignación',
    permisoClave: 'asignaciones.anular',
    motivoObligatorio: true,
  },
  {
    regla: 'RN-09',
    desde: 'ASIGNADA',
    hacia: 'RENDIDA',
    accion: 'Resolución de la rendición final',
    permisoClave: null,
    automatica: true,
  },
  {
    regla: 'RN-09',
    desde: 'VENCIDA',
    hacia: 'RENDIDA',
    accion: 'Resolución de la rendición final',
    permisoClave: null,
    automatica: true,
  },
  {
    regla: 'RN-10',
    desde: 'ASIGNADA',
    hacia: 'REEMITIDA',
    accion: 'Registrar reemisión',
    permisoClave: 'tarjetas.reemitir',
    motivoObligatorio: true,
  },
  {
    regla: 'RN-10',
    desde: 'BLOQUEADA',
    hacia: 'REEMITIDA',
    accion: 'Registrar reemisión',
    permisoClave: 'tarjetas.reemitir',
    motivoObligatorio: true,
  },
  {
    regla: 'RN-10',
    desde: 'VENCIDA',
    hacia: 'REEMITIDA',
    accion: 'Registrar reemisión',
    permisoClave: 'tarjetas.reemitir',
    motivoObligatorio: true,
  },
  {
    regla: 'RN-11',
    desde: 'DISPONIBLE',
    hacia: 'REINTEGRADA',
    accion: 'Registrar reintegro',
    permisoClave: 'saldos.registrar_reintegro',
    motivoObligatorio: true,
  },
  {
    regla: 'RN-11',
    desde: 'ASIGNADA',
    hacia: 'REINTEGRADA',
    accion: 'Registrar reintegro',
    permisoClave: 'saldos.registrar_reintegro',
    motivoObligatorio: true,
  },
  {
    regla: 'RN-11',
    desde: 'RENDIDA',
    hacia: 'REINTEGRADA',
    accion: 'Registrar reintegro',
    permisoClave: 'saldos.registrar_reintegro',
    motivoObligatorio: true,
  },
  {
    regla: 'RN-11',
    desde: 'VENCIDA',
    hacia: 'REINTEGRADA',
    accion: 'Registrar reintegro',
    permisoClave: 'saldos.registrar_reintegro',
    motivoObligatorio: true,
  },
  {
    regla: 'RN-12',
    desde: 'RENDIDA',
    hacia: 'CERRADA',
    accion: 'Cierre definitivo',
    permisoClave: 'tarjetas.cerrar',
    motivoObligatorio: true,
  },
  {
    regla: 'RN-12',
    desde: 'REINTEGRADA',
    hacia: 'CERRADA',
    accion: 'Cierre definitivo',
    permisoClave: 'tarjetas.cerrar',
    motivoObligatorio: true,
  },
  {
    regla: 'RN-12',
    desde: 'REEMITIDA',
    hacia: 'CERRADA',
    accion: 'Cierre definitivo',
    permisoClave: 'tarjetas.cerrar',
    motivoObligatorio: true,
  },
];

/** Etiqueta inicial de un estado, o su código si no es de ninguna entidad conocida. */
export function etiquetaInicial(entidad: EntidadConEstado, codigo: string): string {
  const estados: readonly EstadoInicial[] = ESTADOS_INICIALES[entidad];
  return estados.find((estado) => estado.codigo === codigo)?.etiqueta ?? codigo;
}

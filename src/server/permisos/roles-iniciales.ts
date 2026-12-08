import type { ClaveDePermiso } from './catalogo';

/**
 * Los ocho roles de sistema y su matriz inicial (docs/03-roles-y-permisos.md, «Roles iniciales» y
 * «Matriz inicial de roles y permisos»). La semilla los crea una vez: después la matriz es un dato
 * que el administrador edita, no código.
 */

export type RolInicial = {
  nombre: string;
  descripcion: string;
  permisos: readonly ClaveDePermiso[];
};

/** Panel (ver y personalizar) y crear tickets de soporte: los tienen los ocho roles. */
const COMUNES = ['panel.ver', 'panel.personalizar', 'soporte.crear_ticket'] as const;

/** Las filas «ver» de la matriz, y descargar y exportar: las tienen todos menos Soporte. */
const CONSULTA = [
  'tarjetas.ver',
  'asignaciones.ver',
  'rendiciones.ver',
  'saldos.ver',
  'alertas.ver',
  'documentos.ver',
  'documentos.descargar',
  'reportes.ver',
  'reportes.exportar',
] as const;

/** Lo que hacen con las tarjetas Gestión nacional y el encargado regional. */
const OPERACION_DE_TARJETAS = [
  'tarjetas.crear',
  'tarjetas.cargar_masivo',
  'tarjetas.editar',
  'tarjetas.ajustar_monto',
  'tarjetas.cambiar_estado',
  'tarjetas.reemitir',
  'tarjetas.cerrar',
  'asignaciones.traspasar',
  'asignaciones.crear',
  'asignaciones.registrar_entrega',
  'asignaciones.anular',
  'saldos.registrar_reintegro',
  'saldos.registrar_devolucion',
  'saldos.anular_movimiento',
  'documentos.cargar',
  'documentos.anular',
  'reportes.personalizar',
] as const;

const AUDITORIA = [
  'auditoria.ver_bitacora',
  'auditoria.ver_accesos',
  'auditoria.exportar',
] as const;

const REVISION = ['revision.ver', 'revision.revisar'] as const;

export const ROLES_INICIALES: readonly RolInicial[] = [
  {
    nombre: 'Administrador de plataforma',
    descripcion:
      'Usuarios, roles, unidades, catálogos, parámetros, flujos de aprobación, autenticación y avisos.',
    permisos: [
      ...COMUNES,
      ...CONSULTA,
      // El administrador define el panel por defecto de cada rol (docs/02, O.9).
      'panel.definir_por_defecto',
      'alertas.configurar',
      'reportes.personalizar',
      ...AUDITORIA,
      'soporte.ver_todos',
      'soporte.publicar_avisos',
      'admin.usuarios',
      'admin.roles',
      'admin.unidades',
      'admin.catalogos',
      'admin.parametros',
      'admin.flujos',
      'admin.autenticacion',
      'admin.correos',
    ],
  },
  {
    nombre: 'Gestión nacional',
    descripcion:
      'Registra tarjetas adquiridas, las distribuye a regiones, ve todo el país, cierra tarjetas y emite reportes nacionales.',
    permisos: [...COMUNES, ...CONSULTA, ...OPERACION_DE_TARJETAS],
  },
  {
    nombre: 'Encargado regional',
    descripcion:
      'Recibe y custodia tarjetas, las asigna y entrega, registra reintegros, devoluciones y reemisiones, y emite reportes de su región.',
    permisos: [
      ...COMUNES,
      ...CONSULTA,
      ...OPERACION_DE_TARJETAS,
      'asignaciones.confirmar_recepcion',
    ],
  },
  {
    nombre: 'Responsable de rendición',
    descripcion:
      'Recibe tarjetas, registra gastos, adjunta respaldos, envía rendiciones y corrige observaciones.',
    permisos: [
      ...COMUNES,
      ...CONSULTA,
      'asignaciones.confirmar_recepcion',
      'rendiciones.crear',
      'rendiciones.enviar',
      'rendiciones.anular',
      'documentos.cargar',
    ],
  },
  {
    nombre: 'Revisor',
    descripcion: 'Revisa rendiciones: acepta, observa o rechaza gastos y devuelve para corrección.',
    permisos: [...COMUNES, ...CONSULTA, ...REVISION],
  },
  {
    nombre: 'Aprobador',
    descripcion: 'Aprueba el nivel final y firma.',
    permisos: [...COMUNES, ...CONSULTA, ...REVISION, 'revision.aprobar', 'revision.firmar'],
  },
  {
    nombre: 'Auditor',
    descripcion: 'Solo consulta: bitácora, accesos, reportes y documentos.',
    permisos: [...COMUNES, ...CONSULTA, 'reportes.personalizar', ...AUDITORIA],
  },
  {
    nombre: 'Soporte del proveedor',
    descripcion:
      'Atiende tickets, publica avisos de mantención e informes de disponibilidad. No opera tarjetas ni rendiciones.',
    permisos: [...COMUNES, 'soporte.ver_todos', 'soporte.gestionar', 'soporte.publicar_avisos'],
  },
];

/** Nombre del rol que la semilla le asigna a la cuenta del administrador, con alcance nacional. */
export const ROL_DEL_ADMINISTRADOR = 'Administrador de plataforma';

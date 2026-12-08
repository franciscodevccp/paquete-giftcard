/**
 * Catálogo de permisos (docs/03-roles-y-permisos.md, «Catálogo de permisos»). Toda acción y toda
 * pantalla declara la clave que exige. Al iniciar, el servidor lo copia a la tabla `permiso`
 * (src/server/servicios/roles.ts), y la matriz de cada rol se arma con él.
 */
export const PERMISOS = {
  'panel.ver': 'Ver el panel de inicio',
  'panel.personalizar': 'Personalizar el panel propio',
  'panel.definir_por_defecto': 'Definir el panel por defecto de un rol',
  'tarjetas.ver': 'Ver listado y ficha',
  'tarjetas.crear': 'Registro individual',
  'tarjetas.cargar_masivo': 'Carga masiva',
  'tarjetas.editar': 'Editar datos antes de la primera asignación',
  'tarjetas.ajustar_monto': 'Ajustar el monto después de la primera asignación',
  'tarjetas.cambiar_estado': 'Bloquear, desbloquear, anular y cambiar el subestado',
  'tarjetas.reemitir': 'Registrar reemisión',
  'tarjetas.cerrar': 'Cierre definitivo',
  'asignaciones.ver': 'Ver asignaciones y traspasos',
  'asignaciones.traspasar': 'Traspasar custodia entre unidades',
  'asignaciones.crear': 'Asignar tarjetas',
  'asignaciones.registrar_entrega': 'Registrar la entrega',
  'asignaciones.confirmar_recepcion': 'Confirmar la recepción',
  'asignaciones.anular': 'Anular una asignación sin gastos',
  'rendiciones.ver': 'Ver rendiciones',
  'rendiciones.crear': 'Crear rendición y registrar gastos',
  'rendiciones.enviar': 'Enviar y reenviar a revisión',
  'rendiciones.anular': 'Anular un borrador',
  'revision.ver': 'Ver la bandeja de revisión',
  'revision.revisar': 'Aceptar, observar, rechazar gastos y devolver',
  'revision.aprobar': 'Aprobar el nivel que corresponde',
  'revision.firmar': 'Firmar el acta con firma electrónica',
  'saldos.ver': 'Ver saldos',
  'saldos.registrar_reintegro': 'Registrar reintegros',
  'saldos.registrar_devolucion': 'Registrar devoluciones de fondos',
  'saldos.anular_movimiento': 'Anular un movimiento registrado por error',
  'alertas.ver': 'Ver alertas y notificaciones',
  'alertas.configurar': 'Cambiar reglas de alerta',
  'documentos.ver': 'Consultar y previsualizar',
  'documentos.descargar': 'Descargar archivos y expedientes',
  'documentos.cargar': 'Cargar documentos y nuevas versiones',
  'documentos.anular': 'Anular un documento con motivo',
  'reportes.ver': 'Ver reportes',
  'reportes.exportar': 'Exportar a Excel y PDF',
  'reportes.personalizar': 'Crear reportes personalizados',
  'auditoria.ver_bitacora': 'Consultar la bitácora',
  'auditoria.ver_accesos': 'Consultar el registro de accesos',
  'auditoria.exportar': 'Exportar bitácora y accesos',
  'soporte.crear_ticket': 'Registrar y seguir tickets propios',
  'soporte.ver_todos': 'Ver los tickets de su alcance',
  'soporte.gestionar': 'Asignar, responder, reclasificar y cerrar',
  'soporte.publicar_avisos': 'Publicar avisos de mantención e informes',
  'admin.usuarios': 'Crear, editar, bloquear y desbloquear usuarios',
  'admin.roles': 'Crear y editar roles y permisos',
  'admin.unidades': 'Unidades y centros de responsabilidad',
  'admin.catalogos': 'Catálogos y estados',
  'admin.parametros': 'Parámetros y reglas de negocio',
  'admin.flujos': 'Flujos de aprobación',
  'admin.autenticacion': 'Proveedores de inicio de sesión y firma',
  'admin.correos': 'Bandeja de salida de correos',
} as const;

export type ClaveDePermiso = keyof typeof PERMISOS;

/**
 * Permisos que se separaron de otro (docs/03-roles-y-permisos.md, «Matriz inicial de roles y
 * permisos»): la primera vez que aparecen en la base, se dan a los roles que tienen el de origen.
 * Después son un dato editable más: si el administrador los quita, no vuelven.
 */
export const PERMISOS_DE_ORIGEN: Readonly<Partial<Record<ClaveDePermiso, ClaveDePermiso>>> = {
  // T2.4: ajustar el monto después de la primera asignación (C.5, RN-16).
  'tarjetas.ajustar_monto': 'tarjetas.editar',
};

/** Módulos del catálogo, en el orden de la matriz de permisos, con su nombre en pantalla. */
export const MODULOS_DE_PERMISO = {
  panel: 'Panel',
  tarjetas: 'Tarjetas',
  asignaciones: 'Asignaciones',
  rendiciones: 'Rendiciones',
  revision: 'Revisión',
  saldos: 'Saldos',
  alertas: 'Alertas',
  documentos: 'Documentos',
  reportes: 'Reportes',
  auditoria: 'Auditoría',
  soporte: 'Soporte',
  admin: 'Administración',
} as const;

export type ModuloDePermiso = keyof typeof MODULOS_DE_PERMISO;

export const CLAVES_DE_PERMISO = Object.keys(PERMISOS) as ClaveDePermiso[];

export function esClaveDePermiso(clave: string): clave is ClaveDePermiso {
  return Object.hasOwn(PERMISOS, clave);
}

/** Módulo de una clave: lo que va antes del punto (`tarjetas.crear` es de `tarjetas`). */
export function moduloDe(clave: ClaveDePermiso): ModuloDePermiso {
  return clave.slice(0, clave.indexOf('.')) as ModuloDePermiso;
}

export type GrupoDePermisos = {
  modulo: ModuloDePermiso;
  nombre: string;
  permisos: { clave: ClaveDePermiso; descripcion: string }[];
};

/** El catálogo agrupado por módulo, en el orden de la matriz de permisos. */
export function permisosPorModulo(): GrupoDePermisos[] {
  return (Object.keys(MODULOS_DE_PERMISO) as ModuloDePermiso[]).map((modulo) => ({
    modulo,
    nombre: MODULOS_DE_PERMISO[modulo],
    permisos: CLAVES_DE_PERMISO.filter((clave) => moduloDe(clave) === modulo).map((clave) => ({
      clave,
      descripcion: PERMISOS[clave],
    })),
  }));
}

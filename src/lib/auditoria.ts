import { formatearFechaHora } from './formato';

/**
 * Nombres visibles de la bitácora de auditoría (B.4) y del registro de accesos (B.3). La base guarda
 * códigos (`usuarios`, `CAMBIO_ESTADO`); la pantalla y las exportaciones muestran estas palabras.
 * Cada tarea que agrega un módulo o una acción la suma aquí: una prueba revisa que no falte ninguna.
 */

export const MODULOS_DE_LA_BITACORA = {
  acceso: 'Acceso',
  unidades: 'Unidades organizacionales',
  centros_responsabilidad: 'Centros de responsabilidad',
  roles: 'Roles',
  usuarios: 'Usuarios',
  auditoria: 'Auditoría',
  catalogos: 'Catálogos',
  estados: 'Estados',
  parametros: 'Parámetros',
  tarjetas: 'Tarjetas',
  asignaciones: 'Asignación y entrega',
  documentos: 'Documentos',
  reportes: 'Reportes',
  alertas: 'Alertas',
  soporte: 'Soporte',
  rendiciones: 'Rendición de gastos',
  flujos: 'Flujos de aprobación',
  correos: 'Correos',
} as const satisfies Record<string, string>;

export const ACCIONES_DE_LA_BITACORA = {
  CREAR: 'Crear',
  EDITAR: 'Editar',
  CAMBIO_ESTADO: 'Cambio de estado',
  REVISAR_CARGA: 'Revisión de carga masiva',
  CARGA_MASIVA: 'Carga masiva',
  ASIGNAR_ROL: 'Asignar rol',
  QUITAR_ROL: 'Quitar rol',
  BLOQUEAR: 'Bloquear',
  DESBLOQUEAR: 'Desbloquear',
  DESACTIVAR: 'Desactivar',
  REACTIVAR: 'Reactivar',
  FORZAR_CAMBIO_CLAVE: 'Forzar cambio de contraseña',
  RESTABLECER_CLAVE: 'Restablecer contraseña',
  CERRAR_SESIONES: 'Cerrar sesiones',
  CERRAR_SESION_PROPIA: 'Cerrar una sesión propia',
  EXPORTAR: 'Exportar',
  REGISTRAR: 'Registrar',
  ANULAR: 'Anular',
  CAMBIAR_SUBESTADO: 'Cambiar subestado',
  ANULAR_LOTE: 'Anular lote',
  DESCARGAR_PLANTILLA: 'Descargar plantilla',
  AJUSTAR_MONTO: 'Ajustar monto',
  TRASPASAR: 'Traspasar custodia',
  ASIGNAR: 'Asignar tarjetas',
  REGISTRAR_ENTREGA: 'Registrar entrega',
  CONFIRMAR_RECEPCION: 'Confirmar recepción',
  GENERAR: 'Generar documento',
  DESCARGAR: 'Descargar documento',
  VERIFICAR: 'Verificar documento',
  CARGAR_DOCUMENTO: 'Cargar documento',
  VER_DOCUMENTO: 'Ver documento',
  MARCAR_LEIDA: 'Marcar notificación como leída',
  MARCAR_TODAS_LEIDAS: 'Marcar todas las notificaciones como leídas',
  COMENTAR: 'Comentar',
  RESPONDER: 'Responder',
  ASIGNAR_RESPONSABLE: 'Asignar responsable',
  RECLASIFICAR: 'Reclasificar',
  RESOLVER: 'Resolver',
  CERRAR: 'Cerrar',
  REABRIR: 'Reabrir',
  PUBLICAR_AVISO: 'Publicar aviso',
  REGISTRAR_AUTORIZACION: 'Registrar autorización',
  CANCELAR_AVISO: 'Cancelar aviso',
  FINALIZAR_MANTENCION: 'Finalizar mantención',
  GENERAR_INFORME: 'Generar informe',
  DESCARGAR_INFORME: 'Descargar informe',
  AGREGAR_GASTO: 'Agregar gasto',
  EDITAR_GASTO: 'Editar gasto',
  QUITAR_GASTO: 'Quitar gasto',
  GUARDAR_PREFERENCIAS: 'Guardar preferencias de notificación',
  ENVIAR_ALERTA_DE_PRUEBA: 'Enviar alerta de prueba',
  ENVIAR: 'Enviar a revisión',
  REINICIAR_DEMO: 'Reiniciar la DEMO',
} as const satisfies Record<string, string>;

export const RESULTADOS_DEL_EVENTO = {
  OK: 'Correcto',
  DENEGADO: 'Denegado',
  ERROR: 'Error',
} as const satisfies Record<string, string>;

/** Tipo de registro afectado, con la ruta de su ficha si la tiene. */
export const REGISTROS_DE_LA_BITACORA: Record<string, { nombre: string; ficha?: string }> = {
  UnidadOrganizacional: { nombre: 'Unidad organizacional', ficha: '/administracion/unidades' },
  CentroResponsabilidad: {
    nombre: 'Centro de responsabilidad',
    ficha: '/administracion/centros-responsabilidad',
  },
  Rol: { nombre: 'Rol', ficha: '/administracion/roles' },
  UsuarioRol: { nombre: 'Rol asignado' },
  Usuario: { nombre: 'Usuario', ficha: '/administracion/usuarios' },
  Sesion: { nombre: 'Sesión' },
  ItemCatalogo: { nombre: 'Valor de catálogo', ficha: '/administracion/catalogos/valores' },
  EstadoConfig: { nombre: 'Estado', ficha: '/administracion/estados' },
  TransicionConfig: { nombre: 'Transición de estado' },
  Parametro: { nombre: 'Parámetro', ficha: '/administracion/parametros' },
  Proveedor: { nombre: 'Proveedor', ficha: '/administracion/catalogos/proveedores' },
  OrigenAdquisicion: {
    nombre: 'Origen de adquisición',
    ficha: '/administracion/catalogos/origenes',
  },
  ImputacionPresupuestaria: {
    nombre: 'Imputación presupuestaria',
    ficha: '/administracion/catalogos/imputaciones',
  },
  CuentaContable: {
    nombre: 'Cuenta contable',
    ficha: '/administracion/catalogos/cuentas-contables',
  },
  Tarjeta: { nombre: 'Tarjeta', ficha: '/tarjetas' },
  LoteCarga: { nombre: 'Lote de carga' },
  Traspaso: { nombre: 'Traspaso de custodia', ficha: '/asignaciones/traspasos' },
  Asignacion: { nombre: 'Asignación', ficha: '/asignaciones' },
  Beneficiario: { nombre: 'Beneficiario' },
  Documento: { nombre: 'Documento' },
  ReglaAlerta: { nombre: 'Regla de alerta', ficha: '/administracion/alertas' },
  Notificacion: { nombre: 'Notificación' },
  Ticket: { nombre: 'Ticket', ficha: '/soporte' },
  NivelDeServicio: { nombre: 'Nivel de servicio', ficha: '/administracion/niveles-de-servicio' },
  Feriado: { nombre: 'Feriado', ficha: '/administracion/feriados' },
  AvisoMantencion: { nombre: 'Aviso de mantención', ficha: '/administracion/avisos' },
  InformeDisponibilidad: { nombre: 'Informe de disponibilidad' },
  Rendicion: { nombre: 'Rendición', ficha: '/rendiciones' },
  Gasto: { nombre: 'Gasto' },
  FlujoAprobacion: { nombre: 'Flujo de aprobación', ficha: '/administracion/flujos' },
  CorreoEnviado: { nombre: 'Correo enviado' },
};

export const EVENTOS_DE_ACCESO = {
  INGRESO_OK: 'Ingreso',
  INGRESO_FALLIDO: 'Intento fallido',
  CIERRE_SESION: 'Cierre de sesión',
  SESION_EXPIRADA: 'Sesión expirada',
  BLOQUEO_AUTOMATICO: 'Bloqueo por intentos fallidos',
  BLOQUEO_MANUAL: 'Bloqueo',
  DESBLOQUEO: 'Desbloqueo',
  RECUPERACION_SOLICITADA: 'Recuperación de acceso',
  CLAVE_CAMBIADA: 'Cambio de contraseña',
  MFA_OK: 'Segundo factor correcto',
  MFA_FALLIDO: 'Segundo factor fallido',
  SSO_OK: 'Ingreso con Microsoft',
  SSO_RECHAZADO: 'Ingreso con Microsoft rechazado',
  SESIONES_REVOCADAS: 'Sesiones cerradas',
} as const satisfies Record<string, string>;

export const METODOS_DE_ACCESO = {
  CLAVE: 'Contraseña',
  SSO: 'Microsoft Entra ID',
} as const satisfies Record<string, string>;

/** Motivos y medios que el registro de accesos guarda en su detalle (docs/04, «RegistroAcceso»). */
const MOTIVOS_DE_ACCESO: Record<string, string> = {
  CREDENCIALES: 'correo o contraseña incorrectos',
  BLOQUEO_TEMPORAL: 'cuenta bloqueada por intentos fallidos',
  CUENTA_INACTIVO: 'cuenta desactivada',
  CUENTA_BLOQUEADO: 'cuenta bloqueada',
  CUENTA_DEMO: 'cuenta de demostración',
  LIMITE_POR_IP: 'demasiados intentos desde la misma IP',
  INACTIVIDAD: 'por inactividad',
  VIDA_MAXIMA: 'por duración máxima',
  CAMBIO: 'desde Mi cuenta',
  CAMBIO_OBLIGATORIO: 'cambio obligatorio',
  RECUPERACION: 'con el enlace de recuperación',
  MI_CUENTA: 'desde Mi cuenta',
  ADMINISTRADOR: 'por el administrador',
  BLOQUEO_MANUAL: 'al bloquear la cuenta',
  DESACTIVACION: 'al desactivar la cuenta',
};

/** Nombre visible de un código, o el código mismo si es de una versión posterior. */
export function nombreDe(nombres: Readonly<Record<string, string>>, codigo: string): string {
  return nombres[codigo] ?? codigo;
}

/** Opciones de un filtro de la pantalla, en el orden de los nombres. */
export function opcionesDe(
  nombres: Readonly<Record<string, string>>,
): { valor: string; etiqueta: string }[] {
  return Object.entries(nombres).map(([valor, etiqueta]) => ({ valor, etiqueta }));
}

/** Nombre visible del tipo de registro de un evento: «Unidad organizacional». */
export function nombreDelRegistro(tipo: string): string {
  return REGISTROS_DE_LA_BITACORA[tipo]?.nombre ?? tipo;
}

/** Ruta de la ficha del registro de un evento, o null si ese tipo de registro no tiene ficha. */
export function fichaDelRegistro(tipo: string, id: string): string | null {
  const ficha = REGISTROS_DE_LA_BITACORA[tipo]?.ficha;
  return ficha ? `${ficha}/${encodeURIComponent(id)}` : null;
}

/** Detalle de un acceso en palabras: «correo o contraseña incorrectos, intento 3». */
export function describirDetalleDeAcceso(detalle: unknown): string {
  if (detalle === null || typeof detalle !== 'object' || Array.isArray(detalle)) return '';
  const datos = detalle as Record<string, unknown>;
  const partes: string[] = [];
  for (const clave of ['motivo', 'medio'] as const) {
    const valor = datos[clave];
    if (typeof valor === 'string') partes.push(nombreDe(MOTIVOS_DE_ACCESO, valor));
  }
  if (typeof datos.intento === 'number') partes.push(`intento ${datos.intento}`);
  if (typeof datos.minutos === 'number') partes.push(`por ${datos.minutos} minutos`);
  if (typeof datos.sesiones === 'number') {
    partes.push(datos.sesiones === 1 ? '1 sesión' : `${datos.sesiones} sesiones`);
  }
  if (typeof datos.porUsuarioId === 'string') partes.push('por un administrador');
  return partes.join(', ');
}

/** Nombre visible de los campos que guardan los eventos. Los demás se muestran con su clave. */
const CAMPOS: Record<string, string> = {
  nombre: 'Nombre',
  codigo: 'Código',
  tipo: 'Tipo',
  superior: 'Unidad superior',
  descripcion: 'Descripción',
  permisos: 'Permisos',
  activa: 'Activa',
  activo: 'Activo',
  correo: 'Correo',
  cargo: 'Cargo',
  unidad: 'Unidad',
  estado: 'Estado',
  motivo: 'Motivo',
  rol: 'Rol',
  alcance: 'Alcance',
  usuario: 'Usuario',
  vigenteHasta: 'Vigente hasta',
  debeCambiarClave: 'Debe cambiar su contraseña',
  filas: 'Filas',
  filtros: 'Filtros',
  formato: 'Formato',
  catalogo: 'Catálogo',
  orden: 'Orden',
  etiqueta: 'Etiqueta',
  color: 'Color',
  habilitada: 'Habilitada',
  exigeMotivo: 'Exige motivo',
  valor: 'Valor',
  aCargoDe: 'A cargo de',
  fechaDeEntrega: 'Fecha de entrega',
  entregadoPor: 'Entregó',
  recibidoPor: 'Recibió',
  plazoDeRendicion: 'Plazo de rendición',
  recepcionConfirmada: 'Recepción confirmada',
  subestado: 'Subestado',
  asignacion: 'Asignación',
  unidadCustodia: 'Unidad que custodia',
  tarjetas: 'Tarjetas',
  bloqueadoHasta: 'Bloqueado hasta',
  unidadSuperior: 'Unidad superior',
  regionCodigo: 'Región',
  rut: 'RUT',
  razonSocial: 'Razón social',
  nombreFantasia: 'Nombre de fantasía',
  tipoDeOrigen: 'Tipo de origen',
  numero: 'Número',
  fecha: 'Fecha',
  montoTotal: 'Monto total',
  subtitulo: 'Subtítulo',
  item: 'Ítem',
  denominacion: 'Denominación',
  identificador: 'Identificador de la tarjeta',
  proveedor: 'Proveedor',
  origen: 'Origen de la adquisición',
  montoInicial: 'Monto asignado',
  imputacion: 'Imputación presupuestaria',
  cuentaContable: 'Cuenta contable',
  fechaAdquisicion: 'Fecha de adquisición',
  fechaVencimiento: 'Fecha de vencimiento',
  lote: 'Lote de carga',
  archivo: 'Archivo',
  sha256: 'Huella del archivo (SHA-256)',
  tarjetasAnuladas: 'Tarjetas anuladas',
  detalle: 'Detalle',
  folio: 'Folio',
  traspaso: 'Traspaso de custodia',
  unidadDeOrigen: 'Unidad de origen',
  unidadDeDestino: 'Unidad de destino',
  entrega: 'Entrega',
  recibe: 'Recibe',
  observacion: 'Observación',
  centroDeResponsabilidad: 'Centro de responsabilidad',
  responsable: 'Responsable',
  finalidad: 'Finalidad',
  beneficiarios: 'Beneficiarios',
  documento: 'Documento',
  codigoDeVerificacion: 'Código de verificación',
  huellaDelContenido: 'Huella del contenido (SHA-256)',
  verificacion: 'Resultado de la verificación',
  tipoDocumental: 'Tipo de documento',
  tipoDeArchivo: 'Tipo de archivo',
  tamanoEnBytes: 'Tamaño en bytes',
  origenDelArchivo: 'Origen del archivo',
  canalPlataforma: 'Notificación en la plataforma',
  canalCorreo: 'Correo',
  alResponsable: 'Avisar al responsable',
  rolesDestinatarios: 'Roles destinatarios',
  notificaciones: 'Notificaciones',
  titulo: 'Título',
  nivel: 'Nivel',
  categoria: 'Categoría',
  venceRespuesta: 'Vencimiento de la respuesta',
  venceSolucion: 'Vencimiento de la solución',
  respuesta: 'Plazo de respuesta',
  solucion: 'Plazo de solución',
  inicio: 'Inicio',
  fin: 'Fin',
  fueraDePlazo: 'Fuera de plazo',
  enHorarioLaboral: 'En horario laboral',
  justificacion: 'Justificación',
  autorizadaPor: 'Autorizada por',
  finalizadaEn: 'Finalizada',
  mes: 'Mes',
  disponibilidad: 'Disponibilidad',
  minutosSinRespuesta: 'Minutos sin respuesta',
  minutosEnMantencion: 'Minutos en mantención',
  tarjeta: 'Tarjeta',
  fechaDeUtilizacion: 'Fecha de utilización',
  monto: 'Monto',
  tipoDeDocumento: 'Tipo de documento',
  numeroDeDocumento: 'Número de documento',
  gastos: 'Gastos',
  gasto: 'Gasto',
  giroDeLaFoto: 'Giro de la foto',
  prioridad: 'Prioridad',
  condiciones: 'Condiciones',
  niveles: 'Niveles',
  preferencias: 'Preferencias de notificación',
  destinatario: 'Destinatario',
  archivos: 'Archivos',
  documentos: 'Documentos',
  huella: 'Huella del índice',
  problemas: 'Problemas',
  flujo: 'Flujo de aprobación',
  totalDeclarado: 'Total declarado',
  saldoNoUtilizadoDeclarado: 'Saldo no utilizado declarado',
  baseAnterior: 'Base anterior',
  minutosDeMedicion: 'Minutos de medición conservados',
  informesDeDisponibilidad: 'Informes de disponibilidad conservados',
  archivosBorrados: 'Archivos borrados del almacén',
};

const FECHA_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

/** Un valor guardado en el evento, en texto para la pantalla o la planilla. */
export function textoDelValor(valor: unknown): string {
  if (valor === null || valor === undefined || valor === '') return '(vacío)';
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
  if (typeof valor === 'number') return String(valor);
  if (typeof valor === 'string') {
    return FECHA_ISO.test(valor) ? formatearFechaHora(new Date(valor)) : valor;
  }
  if (Array.isArray(valor)) {
    return valor.length === 0 ? '(ninguno)' : valor.map((item) => textoDelValor(item)).join(', ');
  }
  return Object.entries(valor as Record<string, unknown>)
    .map(([clave, dato]) => `${CAMPOS[clave] ?? clave}: ${textoDelValor(dato)}`)
    .join('; ');
}

export type CambioDeCampo = { campo: string; antes: string; despues: string };

/**
 * Campos que cambiaron en un evento, con su valor anterior y su valor nuevo, en el orden en que los
 * guardó el servicio. Un campo que solo está en uno de los dos lados se muestra vacío en el otro.
 */
export function cambiosDelEvento(antes: unknown, despues: unknown): CambioDeCampo[] {
  const objeto = (valor: unknown): Record<string, unknown> =>
    valor !== null && typeof valor === 'object' && !Array.isArray(valor)
      ? (valor as Record<string, unknown>)
      : {};
  const previos = objeto(antes);
  const nuevos = objeto(despues);
  const campos = [...new Set([...Object.keys(previos), ...Object.keys(nuevos)])];
  return campos.map((campo) => ({
    campo: CAMPOS[campo] ?? campo,
    antes: campo in previos ? textoDelValor(previos[campo]) : '(vacío)',
    despues: campo in nuevos ? textoDelValor(nuevos[campo]) : '(vacío)',
  }));
}

/** Un día «aaaa-mm-dd» como se muestra: «dd-mm-aaaa». */
function diaVisible(dia: string): string {
  const [anio, mes, numero] = dia.split('-');
  return `${numero}-${mes}-${anio}`;
}

type FiltrosAplicados = { busqueda: string; filtros: Readonly<Partial<Record<string, string>>> };

/** Período de los filtros, en palabras. */
function periodoVisible(filtros: FiltrosAplicados['filtros']): string[] {
  return [
    ...(filtros.desde ? [`Desde: ${diaVisible(filtros.desde)}`] : []),
    ...(filtros.hasta ? [`Hasta: ${diaVisible(filtros.hasta)}`] : []),
  ];
}

/** Filtros de la bitácora en palabras, para el archivo exportado y su evento (RN-127). */
export function describirFiltrosDeLaBitacora({ busqueda, filtros }: FiltrosAplicados): string[] {
  return [
    ...(busqueda ? [`Usuario: ${busqueda}`] : []),
    ...(filtros.modulo ? [`Módulo: ${nombreDe(MODULOS_DE_LA_BITACORA, filtros.modulo)}`] : []),
    ...(filtros.accion ? [`Acción: ${nombreDe(ACCIONES_DE_LA_BITACORA, filtros.accion)}`] : []),
    ...(filtros.registro ? [`Registro: ${filtros.registro}`] : []),
    ...(filtros.resultado
      ? [`Resultado: ${nombreDe(RESULTADOS_DEL_EVENTO, filtros.resultado)}`]
      : []),
    ...periodoVisible(filtros),
  ];
}

/** Filtros del registro de accesos en palabras, para el archivo exportado y su evento. */
export function describirFiltrosDeAccesos({ busqueda, filtros }: FiltrosAplicados): string[] {
  return [
    ...(busqueda ? [`Usuario: ${busqueda}`] : []),
    ...(filtros.evento ? [`Evento: ${nombreDe(EVENTOS_DE_ACCESO, filtros.evento)}`] : []),
    ...periodoVisible(filtros),
  ];
}

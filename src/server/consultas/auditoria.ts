import { z } from 'zod';

import type {
  EventoAcceso,
  MetodoAcceso,
  Prisma,
  ResultadoEvento,
} from '@/generated/prisma/client';
import {
  ACCIONES_DE_LA_BITACORA,
  describirDetalleDeAcceso,
  EVENTOS_DE_ACCESO,
  MODULOS_DE_LA_BITACORA,
  RESULTADOS_DEL_EVENTO,
} from '@/lib/auditoria';
import { periodoEnChile } from '@/lib/fechas';
import type { ConfiguracionDeListado, ParametrosDeListado } from '@/lib/listados';
import { describirNavegador } from '@/lib/usuarios';
import type { ResultadoDeVerificacion } from '@/server/auditoria/cadena';
import { db } from '@/server/db';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { tieneAlcanceNacional, tienePermiso, unidadesEnAlcance } from '@/server/permisos/verificar';
import { TAREA_DE_VERIFICACION_DE_LA_CADENA } from '@/server/trabajos/verificar-cadena';

import { obtenerReglaDeAlerta } from './alertas';
import { buscarAsignacionVisible } from './asignaciones';
import { obtenerValorDeCatalogo } from './catalogos';
import {
  obtenerCuenta,
  obtenerImputacion,
  obtenerOrigen,
  obtenerProveedor,
} from './catalogos-de-adquisicion';
import { obtenerEstado } from './estados';
import { obtenerFlujo } from './flujos';
import { obtenerAviso } from './mantenciones';
import { obtenerFeriado, obtenerNivelDeServicio } from './niveles-de-servicio';
import { obtenerParametro } from './parametros';
import { obtenerRol } from './roles';
import { buscarRendicionVisible } from './rendiciones';
import { buscarTarjetaVisible } from './tarjetas';
import { buscarTicketVisible } from './tickets';
import { buscarTraspasoVisible } from './traspasos';
import { obtenerCentro, obtenerUnidad } from './unidades';
import { obtenerUsuario } from './usuarios';
import { documentosVisibles } from './visibilidad-de-documentos';

/**
 * Lecturas de la bitácora de auditoría (B.4, J.13) y del registro de accesos (B.3). No tienen
 * filtro de unidad: se controlan solo por permiso (docs/03-roles-y-permisos.md, «Reglas de
 * alcance»). Sin el permiso, no devuelven nada. El historial de una ficha lo ve quien puede ver la
 * ficha (docs/06-modulos-y-pantallas.md, regla 8).
 */

const claves = (nombres: Record<string, string>) => Object.keys(nombres);

export const LISTADO_DE_LA_BITACORA = {
  ordenes: ['fecha'],
  ordenPorDefecto: 'fecha',
  direccionPorDefecto: 'desc',
  filtros: {
    modulo: claves(MODULOS_DE_LA_BITACORA),
    accion: claves(ACCIONES_DE_LA_BITACORA),
    registro: 'texto',
    resultado: claves(RESULTADOS_DEL_EVENTO),
    desde: 'dia',
    hasta: 'dia',
  },
} as const satisfies ConfiguracionDeListado<string, string>;

export type FiltroDeLaBitacora = keyof typeof LISTADO_DE_LA_BITACORA.filtros;
/** La búsqueda (`q`) es por usuario: su nombre o su correo. */
export type ParametrosDeLaBitacora = ParametrosDeListado<'fecha', FiltroDeLaBitacora>;

export const LISTADO_DE_ACCESOS = {
  ordenes: ['fecha'],
  ordenPorDefecto: 'fecha',
  direccionPorDefecto: 'desc',
  filtros: { evento: claves(EVENTOS_DE_ACCESO), desde: 'dia', hasta: 'dia' },
} as const satisfies ConfiguracionDeListado<string, string>;

export type FiltroDeAccesos = keyof typeof LISTADO_DE_ACCESOS.filtros;
/** La búsqueda (`q`) es por usuario: su nombre, su correo o el correo intentado. */
export type ParametrosDeAccesos = ParametrosDeListado<'fecha', FiltroDeAccesos>;

export const LISTADO_DEL_HISTORIAL = {
  ordenes: ['fecha'],
  ordenPorDefecto: 'fecha',
  direccionPorDefecto: 'desc',
} as const satisfies ConfiguracionDeListado<string, never>;

export type ParametrosDelHistorial = ParametrosDeListado<'fecha', never>;

/** Condición de un período: desde el inicio de `desde` hasta el fin de `hasta`, en hora de Chile. */
function periodo(desde: string | undefined, hasta: string | undefined): Prisma.DateTimeFilter {
  return periodoEnChile(desde, hasta);
}

const textoSinMayusculas = (texto: string) => ({ contains: texto, mode: 'insensitive' as const });

/** Condición de la bitácora para los filtros de la pantalla. La usa también la exportación. */
export function condicionDeLaBitacora(
  parametros: Pick<ParametrosDeLaBitacora, 'busqueda' | 'filtros'>,
): Prisma.EventoAuditoriaWhereInput {
  const { busqueda, filtros } = parametros;
  const registro = filtros.registro;
  return {
    AND: [
      busqueda
        ? {
            OR: [
              { usuarioNombre: textoSinMayusculas(busqueda) },
              { usuario: { email: textoSinMayusculas(busqueda) } },
            ],
          }
        : {},
      filtros.modulo ? { modulo: filtros.modulo } : {},
      filtros.accion ? { accion: filtros.accion } : {},
      filtros.resultado ? { resultado: filtros.resultado as ResultadoEvento } : {},
      registro
        ? { OR: [{ entidadFolio: textoSinMayusculas(registro) }, { entidadId: registro }] }
        : {},
      filtros.desde || filtros.hasta ? { fecha: periodo(filtros.desde, filtros.hasta) } : {},
    ],
  };
}

/** Condición del registro de accesos para los filtros de la pantalla. La usa la exportación. */
export function condicionDeAccesos(
  parametros: Pick<ParametrosDeAccesos, 'busqueda' | 'filtros'>,
): Prisma.RegistroAccesoWhereInput {
  const { busqueda, filtros } = parametros;
  return {
    AND: [
      busqueda
        ? {
            OR: [
              { usuario: { name: textoSinMayusculas(busqueda) } },
              { usuario: { email: textoSinMayusculas(busqueda) } },
              { correoIntentado: textoSinMayusculas(busqueda) },
            ],
          }
        : {},
      filtros.evento ? { evento: filtros.evento as EventoAcceso } : {},
      filtros.desde || filtros.hasta ? { fecha: periodo(filtros.desde, filtros.hasta) } : {},
    ],
  };
}

/** Orden de los listados: lo más reciente primero, con el número de evento para desempatar. */
export function ordenDeLaBitacora(
  direccion: 'asc' | 'desc',
): Prisma.EventoAuditoriaOrderByWithRelationInput[] {
  return [{ fecha: direccion }, { id: direccion }];
}

export const COLUMNAS_DE_LA_FILA = {
  id: true,
  fecha: true,
  usuarioId: true,
  usuarioNombre: true,
  rolNombre: true,
  modulo: true,
  accion: true,
  entidadTipo: true,
  entidadId: true,
  entidadFolio: true,
  descripcion: true,
  resultado: true,
  ip: true,
} as const satisfies Prisma.EventoAuditoriaSelect;

export type FilaDeEvento = {
  /** Número del evento, en texto: es un entero de 64 bits. */
  id: string;
  fecha: Date;
  usuario: { id: string | null; nombre: string | null; rol: string | null };
  modulo: string;
  accion: string;
  registro: { tipo: string | null; id: string | null; folio: string | null };
  descripcion: string;
  resultado: ResultadoEvento;
  ip: string | null;
};

type FilaLeida = Prisma.EventoAuditoriaGetPayload<{ select: typeof COLUMNAS_DE_LA_FILA }>;

export function aFilaDeEvento(fila: FilaLeida): FilaDeEvento {
  return {
    id: fila.id.toString(),
    fecha: fila.fecha,
    usuario: { id: fila.usuarioId, nombre: fila.usuarioNombre, rol: fila.rolNombre },
    modulo: fila.modulo,
    accion: fila.accion,
    registro: { tipo: fila.entidadTipo, id: fila.entidadId, folio: fila.entidadFolio },
    descripcion: fila.descripcion,
    resultado: fila.resultado,
    ip: fila.ip,
  };
}

function paginaDe(parametros: { pagina: number; tamano: number }) {
  return { skip: (parametros.pagina - 1) * parametros.tamano, take: parametros.tamano };
}

/** Listado de la bitácora, con `auditoria.ver_bitacora`. */
export async function listarEventos(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeLaBitacora,
): Promise<{ filas: FilaDeEvento[]; total: number }> {
  if (!tienePermiso(usuario, 'auditoria.ver_bitacora')) return { filas: [], total: 0 };
  const where = condicionDeLaBitacora(parametros);
  const [total, filas] = await Promise.all([
    db.eventoAuditoria.count({ where }),
    db.eventoAuditoria.findMany({
      where,
      orderBy: ordenDeLaBitacora(parametros.direccion),
      ...paginaDe(parametros),
      select: COLUMNAS_DE_LA_FILA,
    }),
  ]);
  return { filas: filas.map(aFilaDeEvento), total };
}

export type DetalleDeEvento = FilaDeEvento & {
  agenteUsuario: string | null;
  datosAntes: unknown;
  datosDespues: unknown;
  hash: string;
  hashAnterior: string | null;
};

/** Un evento de la bitácora por su número, con `auditoria.ver_bitacora`. Null si no existe. */
export async function obtenerEvento(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<DetalleDeEvento | null> {
  if (!tienePermiso(usuario, 'auditoria.ver_bitacora')) return null;
  // El número llega desde la URL: si no es un entero positivo, el evento no existe.
  if (!/^[1-9]\d{0,17}$/.test(id)) return null;
  const evento = await db.eventoAuditoria.findUnique({
    where: { id: BigInt(id) },
    select: {
      ...COLUMNAS_DE_LA_FILA,
      agenteUsuario: true,
      datosAntes: true,
      datosDespues: true,
      hash: true,
      hashAnterior: true,
    },
  });
  if (!evento) return null;
  return {
    ...aFilaDeEvento(evento),
    agenteUsuario: evento.agenteUsuario,
    datosAntes: evento.datosAntes,
    datosDespues: evento.datosDespues,
    hash: evento.hash,
    hashAnterior: evento.hashAnterior,
  };
}

const esquemaDeLaVerificacion = z.object({
  eventos: z.number(),
  integra: z.boolean(),
  motivo: z.enum(['HUELLA_ALTERADA', 'ENLACE_ROTO', 'FINAL_DISTINTO']).nullable(),
  primerEventoAlterado: z.string().nullable(),
  huellaFinal: z.string().nullable(),
}) satisfies z.ZodType<ResultadoDeVerificacion>;

export type UltimaVerificacion = { fecha: Date; resultado: ResultadoDeVerificacion };

/** Resultado de la última verificación diaria de la cadena de huellas, o null si no ha corrido. */
export async function ultimaVerificacionDeLaCadena(
  usuario: ContextoDeUsuario,
): Promise<UltimaVerificacion | null> {
  if (!tienePermiso(usuario, 'auditoria.ver_bitacora')) return null;
  const ejecucion = await db.ejecucionTarea.findFirst({
    where: { tarea: TAREA_DE_VERIFICACION_DE_LA_CADENA },
    orderBy: { franja: 'desc' },
    select: { iniciadaEn: true, detalle: true },
  });
  const resultado = esquemaDeLaVerificacion.safeParse(ejecucion?.detalle);
  if (!ejecucion || !resultado.success) return null;
  return { fecha: ejecucion.iniciadaEn, resultado: resultado.data };
}

export type FilaDeAcceso = {
  id: string;
  fecha: Date;
  usuario: { id: string; nombre: string; correo: string } | null;
  correoIntentado: string | null;
  evento: EventoAcceso;
  metodo: MetodoAcceso | null;
  ip: string | null;
  navegador: string;
  detalle: string;
};

export const COLUMNAS_DEL_ACCESO = {
  id: true,
  fecha: true,
  correoIntentado: true,
  evento: true,
  metodo: true,
  ip: true,
  agenteUsuario: true,
  detalle: true,
  usuario: { select: { id: true, name: true, email: true } },
} as const satisfies Prisma.RegistroAccesoSelect;

type AccesoLeido = Prisma.RegistroAccesoGetPayload<{ select: typeof COLUMNAS_DEL_ACCESO }>;

export function aFilaDeAcceso(acceso: AccesoLeido): FilaDeAcceso {
  return {
    id: acceso.id,
    fecha: acceso.fecha,
    usuario: acceso.usuario && {
      id: acceso.usuario.id,
      nombre: acceso.usuario.name,
      correo: acceso.usuario.email,
    },
    correoIntentado: acceso.correoIntentado,
    evento: acceso.evento,
    metodo: acceso.metodo,
    ip: acceso.ip,
    navegador: describirNavegador(acceso.agenteUsuario),
    detalle: describirDetalleDeAcceso(acceso.detalle),
  };
}

/** Registro de accesos, con `auditoria.ver_accesos`. */
export async function listarAccesos(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeAccesos,
): Promise<{ filas: FilaDeAcceso[]; total: number }> {
  if (!tienePermiso(usuario, 'auditoria.ver_accesos')) return { filas: [], total: 0 };
  const where = condicionDeAccesos(parametros);
  const [total, filas] = await Promise.all([
    db.registroAcceso.count({ where }),
    db.registroAcceso.findMany({
      where,
      orderBy: [{ fecha: parametros.direccion }, { id: parametros.direccion }],
      ...paginaDe(parametros),
      select: COLUMNAS_DEL_ACCESO,
    }),
  ]);
  return { filas: filas.map(aFilaDeAcceso), total };
}

/** Registros cuyos eventos forman un historial: su tipo en la bitácora y sus identificadores. */
type RegistrosDelHistorial = readonly { tipo: string; ids: readonly string[] }[];

async function historialDe(
  registros: RegistrosDelHistorial,
  parametros: ParametrosDelHistorial,
): Promise<{ filas: FilaDeEvento[]; total: number }> {
  const where: Prisma.EventoAuditoriaWhereInput = {
    OR: registros
      .filter(({ ids }) => ids.length > 0)
      .map(({ tipo, ids }) => ({ entidadTipo: tipo, entidadId: { in: [...ids] } })),
  };
  const [total, filas] = await Promise.all([
    db.eventoAuditoria.count({ where }),
    db.eventoAuditoria.findMany({
      where,
      orderBy: ordenDeLaBitacora(parametros.direccion),
      ...paginaDe(parametros),
      select: COLUMNAS_DE_LA_FILA,
    }),
  ]);
  return { filas: filas.map(aFilaDeEvento), total };
}

/** Historial de una unidad que el usuario puede ver, o null. */
export async function historialDeUnidad(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDelHistorial,
) {
  const unidad = await obtenerUnidad(usuario, id);
  if (!unidad) return null;
  const eventos = await historialDe(
    [{ tipo: 'UnidadOrganizacional', ids: [unidad.id] }],
    parametros,
  );
  return { registro: unidad, ...eventos };
}

/** Historial de un centro de responsabilidad que el usuario puede ver, o null. */
export async function historialDeCentro(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDelHistorial,
) {
  const centro = await obtenerCentro(usuario, id);
  if (!centro) return null;
  const eventos = await historialDe(
    [{ tipo: 'CentroResponsabilidad', ids: [centro.id] }],
    parametros,
  );
  return { registro: centro, ...eventos };
}

/**
 * Historial de un rol, o null: sus cambios y las asignaciones del rol en las unidades donde el
 * usuario administra usuarios, las mismas que muestra la ficha.
 */
export async function historialDeRol(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDelHistorial,
) {
  const rol = await obtenerRol(usuario, id);
  if (!rol) return null;
  const asignaciones = tienePermiso(usuario, 'admin.usuarios')
    ? await db.usuarioRol.findMany({
        where: { rolId: rol.id, unidad: unidadesEnAlcance(usuario, 'admin.usuarios') },
        select: { id: true },
      })
    : [];
  const eventos = await historialDe(
    [
      { tipo: 'Rol', ids: [rol.id] },
      { tipo: 'UsuarioRol', ids: asignaciones.map(({ id: asignacion }) => asignacion) },
    ],
    parametros,
  );
  return { registro: rol, ...eventos };
}

/** Historial de un usuario, o null: sus cambios y las asignaciones de sus roles. */
export async function historialDeUsuario(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDelHistorial,
) {
  const ficha = await obtenerUsuario(usuario, id);
  if (!ficha) return null;
  const asignaciones = await db.usuarioRol.findMany({
    where: { usuarioId: ficha.id },
    select: { id: true },
  });
  const eventos = await historialDe(
    [
      { tipo: 'Usuario', ids: [ficha.id] },
      { tipo: 'UsuarioRol', ids: asignaciones.map(({ id: asignacion }) => asignacion) },
    ],
    parametros,
  );
  return { registro: ficha, ...eventos };
}

/** Historial de un valor de catálogo, o null si no existe o el usuario no administra los catálogos. */
export async function historialDeValorDeCatalogo(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDelHistorial,
) {
  const valor = await obtenerValorDeCatalogo(usuario, id);
  if (!valor) return null;
  const eventos = await historialDe([{ tipo: 'ItemCatalogo', ids: [valor.id] }], parametros);
  return { registro: valor, ...eventos };
}

/** Historial de un estado, o null si no existe o el usuario no administra los estados. */
export async function historialDeEstado(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDelHistorial,
) {
  const estado = await obtenerEstado(usuario, id);
  if (!estado) return null;
  const eventos = await historialDe([{ tipo: 'EstadoConfig', ids: [estado.id] }], parametros);
  return { registro: estado, ...eventos };
}

/**
 * Historial común de las transiciones de la tarjeta, que se editan juntas, o null si el usuario no
 * administra los estados.
 */
export async function historialDeTransiciones(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDelHistorial,
) {
  if (!tieneAlcanceNacional(usuario, 'admin.catalogos')) return null;
  const transiciones = await db.transicionConfig.findMany({
    where: { entidad: 'TARJETA' },
    select: { id: true },
  });
  return historialDe(
    [{ tipo: 'TransicionConfig', ids: transiciones.map(({ id: transicion }) => transicion) }],
    parametros,
  );
}

/** Historial de un parámetro, o null si no existe o el usuario no administra los parámetros. */
export async function historialDeParametro(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDelHistorial,
) {
  const parametro = await obtenerParametro(usuario, id);
  if (!parametro) return null;
  const eventos = await historialDe([{ tipo: 'Parametro', ids: [parametro.id] }], parametros);
  return { registro: parametro, ...eventos };
}

/** Historial de un proveedor, o null si no existe o el usuario no administra los catálogos. */
export async function historialDeProveedor(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDelHistorial,
) {
  const proveedor = await obtenerProveedor(usuario, id);
  if (!proveedor) return null;
  const eventos = await historialDe([{ tipo: 'Proveedor', ids: [proveedor.id] }], parametros);
  return { registro: proveedor, ...eventos };
}

/** Historial de un origen de adquisición, o null si no existe o el usuario no administra los catálogos. */
export async function historialDeOrigen(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDelHistorial,
) {
  const origen = await obtenerOrigen(usuario, id);
  if (!origen) return null;
  const eventos = await historialDe([{ tipo: 'OrigenAdquisicion', ids: [origen.id] }], parametros);
  return { registro: origen, ...eventos };
}

/** Historial de una imputación presupuestaria, o null si no existe o el usuario no administra los catálogos. */
export async function historialDeImputacion(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDelHistorial,
) {
  const imputacion = await obtenerImputacion(usuario, id);
  if (!imputacion) return null;
  const eventos = await historialDe(
    [{ tipo: 'ImputacionPresupuestaria', ids: [imputacion.id] }],
    parametros,
  );
  return { registro: imputacion, ...eventos };
}

/** Historial de una cuenta contable, o null si no existe o el usuario no administra los catálogos. */
export async function historialDeCuenta(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDelHistorial,
) {
  const cuenta = await obtenerCuenta(usuario, id);
  if (!cuenta) return null;
  const eventos = await historialDe([{ tipo: 'CuentaContable', ids: [cuenta.id] }], parametros);
  return { registro: cuenta, ...eventos };
}

/** Historial de una tarjeta que el usuario ve (`tarjetas.ver` sobre la unidad que la custodia), o null. */
export async function historialDeTarjeta(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDelHistorial,
) {
  const tarjeta = await buscarTarjetaVisible(usuario, id);
  if (!tarjeta) return null;
  const eventos = await historialDe([{ tipo: 'Tarjeta', ids: [tarjeta.id] }], parametros);
  return { registro: tarjeta, ...eventos };
}

/**
 * Historial de un traspaso de custodia que el usuario ve (`asignaciones.ver` sobre su unidad de
 * origen o la de destino), o null.
 */
export async function historialDeTraspaso(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDelHistorial,
) {
  const traspaso = await buscarTraspasoVisible(usuario, id);
  if (!traspaso) return null;
  const eventos = await historialDe([{ tipo: 'Traspaso', ids: [traspaso.id] }], parametros);
  return { registro: traspaso, ...eventos };
}

/**
 * Historial de una asignación que el usuario ve (`asignaciones.ver` sobre su unidad de origen o la
 * de destino), o null.
 */
export async function historialDeAsignacion(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDelHistorial,
) {
  const asignacion = await buscarAsignacionVisible(usuario, id);
  if (!asignacion) return null;
  const eventos = await historialDe([{ tipo: 'Asignacion', ids: [asignacion.id] }], parametros);
  return { registro: asignacion, ...eventos };
}

/** Historial de una regla de alerta, o null si no existe o el usuario no configura las alertas. */
export async function historialDeReglaDeAlerta(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDelHistorial,
) {
  const regla = await obtenerReglaDeAlerta(usuario, id);
  if (!regla) return null;
  const eventos = await historialDe([{ tipo: 'ReglaAlerta', ids: [regla.id] }], parametros);
  return { registro: regla, ...eventos };
}

/**
 * Historial de un ticket de soporte que el usuario ve (quien lo registró, o soporte con su alcance),
 * o null.
 */
export async function historialDeTicket(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDelHistorial,
) {
  const ticket = await buscarTicketVisible(usuario, id);
  if (!ticket) return null;
  const eventos = await historialDe([{ tipo: 'Ticket', ids: [ticket.id] }], parametros);
  return { registro: ticket, ...eventos };
}

/**
 * Historial de un nivel de la tabla de niveles de servicio, o null si no existe o el usuario no
 * administra los niveles.
 */
export async function historialDeNivelDeServicio(
  usuario: ContextoDeUsuario,
  nivel: string,
  parametros: ParametrosDelHistorial,
) {
  const registro = await obtenerNivelDeServicio(usuario, nivel);
  if (!registro) return null;
  const eventos = await historialDe(
    [{ tipo: 'NivelDeServicio', ids: [registro.nivel] }],
    parametros,
  );
  return { registro, ...eventos };
}

/** Historial de un feriado, o null si no existe o el usuario no administra los feriados. */
export async function historialDeFeriado(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDelHistorial,
) {
  const feriado = await obtenerFeriado(usuario, id);
  if (!feriado) return null;
  const eventos = await historialDe([{ tipo: 'Feriado', ids: [feriado.id] }], parametros);
  return { registro: feriado, ...eventos };
}

/** Historial de un aviso de mantención, o null si no existe o el usuario no administra los avisos. */
export async function historialDeAviso(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDelHistorial,
) {
  const aviso = await obtenerAviso(usuario, id);
  if (!aviso) return null;
  const eventos = await historialDe([{ tipo: 'AvisoMantencion', ids: [aviso.id] }], parametros);
  return { registro: aviso, ...eventos };
}

/**
 * Historial de una rendición que el usuario ve (T4.2): sus eventos, los de sus gastos y los de sus
 * respaldos (T4.3: la carga, la vista previa y la descarga), o null si no la ve.
 */
export async function historialDeRendicion(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDelHistorial,
) {
  const rendicion = await buscarRendicionVisible(usuario, id);
  if (!rendicion) return null;
  const [gastos, respaldos] = await Promise.all([
    db.gasto.findMany({ where: { rendicionId: rendicion.id }, select: { id: true } }),
    db.documento.findMany({ where: { rendicionId: rendicion.id }, select: { id: true } }),
  ]);
  const eventos = await historialDe(
    [
      { tipo: 'Rendicion', ids: [rendicion.id] },
      { tipo: 'Gasto', ids: gastos.map((gasto) => gasto.id) },
      { tipo: 'Documento', ids: respaldos.map((respaldo) => respaldo.id) },
    ],
    parametros,
  );
  return { registro: rendicion, ...eventos };
}

/** Historial de un flujo de aprobación, o null si no existe o el usuario no administra los flujos. */
export async function historialDeFlujo(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDelHistorial,
) {
  const flujo = await obtenerFlujo(usuario, id);
  if (!flujo) return null;
  const eventos = await historialDe([{ tipo: 'FlujoAprobacion', ids: [flujo.id] }], parametros);
  return { registro: flujo, ...eventos };
}

/**
 * Un documento que el usuario ve con `documentos.ver` y el alcance de su registro (RN-103), con la
 * raíz de sus versiones, o null.
 */
async function documentoVisible(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<{ id: string; raizId: string; nombreOriginal: string } | null> {
  if (!tienePermiso(usuario, 'documentos.ver') || !z.uuid().safeParse(id).success) return null;
  return db.documento.findFirst({
    where: { AND: [{ id }, documentosVisibles(usuario, 'documentos.ver')] },
    select: { id: true, raizId: true, nombreOriginal: true },
  });
}

/**
 * Historial de un documento (I.8, T8.2), o null si el usuario no lo ve: los eventos de todas sus
 * versiones, desde la carga de la primera.
 */
export async function historialDeDocumento(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDelHistorial,
) {
  const documento = await documentoVisible(usuario, id);
  if (!documento) return null;
  const versiones = await db.documento.findMany({
    where: { raizId: documento.raizId },
    select: { id: true },
  });
  const eventos = await historialDe(
    [{ tipo: 'Documento', ids: versiones.map((version) => version.id) }],
    parametros,
  );
  return { registro: documento, ...eventos };
}

/** Las consultas de un documento en la bitácora: vista previa, descarga y verificación (RN-104). */
const CONSULTAS_DE_UN_DOCUMENTO = ['VER_DOCUMENTO', 'DESCARGAR', 'VERIFICAR'];

/**
 * «Consultas y descargas» de una versión de un documento (I.8, RN-104, T8.2), o null si el usuario no
 * lo ve: sus vistas previas, descargas y verificaciones, con quién, cuándo y su resultado, de a una
 * página.
 */
export async function consultasDelDocumento(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDelHistorial,
): Promise<{ filas: FilaDeEvento[]; total: number } | null> {
  const documento = await documentoVisible(usuario, id);
  if (!documento) return null;
  const where: Prisma.EventoAuditoriaWhereInput = {
    entidadTipo: 'Documento',
    entidadId: documento.id,
    modulo: 'documentos',
    accion: { in: CONSULTAS_DE_UN_DOCUMENTO },
  };
  const [total, filas] = await Promise.all([
    db.eventoAuditoria.count({ where }),
    db.eventoAuditoria.findMany({
      where,
      orderBy: ordenDeLaBitacora(parametros.direccion),
      ...paginaDe(parametros),
      select: COLUMNAS_DE_LA_FILA,
    }),
  ]);
  return { filas: filas.map(aFilaDeEvento), total };
}

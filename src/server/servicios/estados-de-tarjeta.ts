import type { EstadoTarjeta, Prisma, TipoMovimientoTarjeta } from '@/generated/prisma/client';
import {
  buscarTransicion,
  CODIGO_DEL_MOTIVO_OTRO,
  type Anulacion,
  type Bloqueo,
  type CambioDeSubestado,
  type Desbloqueo,
  type RechazoDeTransicion,
  type ReglaDeTransicion,
} from '@/lib/estados-de-tarjeta';
import { diaEnChileComoFecha } from '@/lib/fechas';
import { formatearFechaCalendario } from '@/lib/formato';
import { validarMotivo } from '@/lib/validaciones';
import type {
  ClienteDeTransaccion,
  ContextoDeServicio,
  EventoDeBitacora,
} from '@/server/acciones/cliente';
import { registrarEnBitacora } from '@/server/auditoria/bitacora';
import type { ClaveDeCatalogo } from '@/server/configuracion/catalogos';
import { ESTADOS_DE_TARJETA, etiquetaInicial } from '@/server/configuracion/estados';
import {
  ErrorDeConflicto,
  ErrorDeNegocio,
  ErrorDeValidacion,
  ErrorNoEncontrado,
} from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { estaEnAlcance, exigirAlcance, exigirPermiso } from '@/server/permisos/verificar';

import { exigirValorDeCatalogo, type ValorElegido } from './catalogos';
import { anularBorradoresAlAnular } from './rendiciones-de-la-tarjeta';

/**
 * Máquina de estados de la tarjeta (C.8, C.9, L.4; docs/05-reglas-de-negocio.md, secciones 1.1 y
 * 1.2). Todo cambio de estado pasa por aquí: aplica la tabla `TransicionConfig` (que la transición
 * exista y esté habilitada), el permiso con alcance sobre la unidad que custodia la tarjeta, el
 * motivo, el subestado del estado nuevo y el control de versión. Cada cambio deja un
 * `MovimientoTarjeta` y un evento en la bitácora, en la misma transacción.
 *
 * Las personas hacen las transiciones manuales: bloquear, desbloquear y anular (T2.2); asignar,
 * reemitir, reintegrar y cerrar llegan con sus tareas y usan la misma máquina. La plataforma hace
 * las automáticas, como el vencimiento diario (RN-07).
 */

const PERMISO: ClaveDePermiso = 'tarjetas.cambiar_estado';

/** Movimientos por inserción, uno tras otro, como los eventos de la bitácora (docs/07, trampas). */
const MOVIMIENTOS_POR_LOTE = 1000;

/** Tarjeta como la lee la máquina. Una sola relación: en una transacción, de a una (docs/07). */
const SELECCION_DE_TARJETA = {
  id: true,
  identificador: true,
  estado: true,
  estadoPrevio: true,
  subestadoId: true,
  version: true,
  unidadCustodiaId: true,
  responsableCustodiaId: true,
  fechaEntrega: true,
  fechaLimiteRendicion: true,
  unidadCustodia: { select: { ruta: true } },
} satisfies Prisma.TarjetaSelect;

type TarjetaLeida = Prisma.TarjetaGetPayload<{ select: typeof SELECCION_DE_TARJETA }>;

export type ResultadoDelCambio = { id: string; estado: EstadoTarjeta; version: number };

function esEstadoDeTarjeta(codigo: string): codigo is EstadoTarjeta {
  return (ESTADOS_DE_TARJETA as readonly string[]).includes(codigo);
}

/**
 * Lee la tarjeta y exige el permiso sobre la unidad que la custodia. Fuera del alcance responde «no
 * encontrado», como si no existiera (docs/08-seguridad.md, sección 3).
 */
async function tarjetaEnAlcance(ctx: ContextoDeServicio, id: string): Promise<TarjetaLeida> {
  const tarjeta = await ctx.tx.tarjeta.findUnique({ where: { id }, select: SELECCION_DE_TARJETA });
  if (!tarjeta) throw new ErrorNoEncontrado(`Tarjeta ${id} inexistente`);
  exigirAlcance(ctx.usuario, PERMISO, tarjeta.unidadCustodia.ruta);
  return tarjeta;
}

function exigirVersion(tarjeta: TarjetaLeida, version: number): void {
  if (tarjeta.version !== version) {
    throw new ErrorDeConflicto(`Tarjeta ${tarjeta.id}, versión ${version}`);
  }
}

/** Etiquetas vigentes de los estados de la tarjeta: el administrador las cambia (L.4). */
export async function etiquetasDeEstados(tx: ClienteDeTransaccion): Promise<Map<string, string>> {
  const etiquetas = new Map<string, string>(
    ESTADOS_DE_TARJETA.map((codigo) => [codigo, etiquetaInicial('TARJETA', codigo)]),
  );
  const guardadas = await tx.estadoConfig.findMany({
    where: { entidad: 'TARJETA' },
    select: { codigo: true, etiqueta: true },
  });
  for (const { codigo, etiqueta } of guardadas) etiquetas.set(codigo, etiqueta);
  return etiquetas;
}

/** El mensaje de un cambio que la tabla de transiciones no permite. */
function mensajeDeRechazo(
  rechazo: RechazoDeTransicion,
  datos: { desde: string; hacia: string; verbo: string; accion: string | null },
): string {
  switch (rechazo) {
    case 'ESTADO_FINAL':
      return `La tarjeta está «${datos.desde}», un estado final: ya no cambia de estado.`;
    case 'MISMO_ESTADO':
      return `La tarjeta ya está «${datos.hacia}».`;
    case 'DESHABILITADA':
      return `La administración deshabilitó «${datos.accion ?? datos.verbo}» para las tarjetas «${datos.desde}».`;
    case 'SIN_TRANSICION':
    case 'OTRO_ORIGEN':
      return `Una tarjeta «${datos.desde}» no se puede ${datos.verbo}.`;
  }
}

/**
 * La transición de `desde` a `hacia` que pide una persona, según la tabla `TransicionConfig`
 * (docs/05, sección 1.2): debe existir, ser manual y estar habilitada. Si no, se rechaza con un
 * mensaje para el usuario. Quien la pide exige después su permiso sobre la unidad que custodia cada
 * tarjeta. La usan los cambios de una tarjeta y los de varias a la vez, como la asignación (RN-02) y
 * su anulación (RN-08).
 */
export async function transicionDePersona(
  tx: ClienteDeTransaccion,
  pedido: { desde: EstadoTarjeta; hacia: EstadoTarjeta; verbo: string },
  etiquetas: Map<string, string>,
): Promise<ReglaDeTransicion> {
  const reglas = await tx.transicionConfig.findMany({
    where: { entidad: 'TARJETA' },
    select: {
      regla: true,
      desde: true,
      hacia: true,
      accion: true,
      permisoClave: true,
      automatica: true,
      activa: true,
    },
  });
  const resultado = buscarTransicion(reglas, pedido.desde, pedido.hacia, 'PERSONA');
  if (resultado.permitida) return resultado.transicion;
  const accion = reglas.find(
    (regla) => regla.desde === pedido.desde && regla.hacia === pedido.hacia,
  )?.accion;
  throw new ErrorDeNegocio(
    mensajeDeRechazo(resultado.rechazo, {
      desde: etiquetas.get(pedido.desde) ?? pedido.desde,
      hacia: etiquetas.get(pedido.hacia) ?? pedido.hacia,
      verbo: pedido.verbo,
      accion: accion ?? null,
    }),
  );
}

/** Estado al que pertenece un subestado: `datos.estado` del valor de catálogo. */
function estadoDelSubestado(datos: Prisma.JsonValue): string | null {
  if (datos === null || typeof datos !== 'object' || Array.isArray(datos)) return null;
  return typeof datos.estado === 'string' ? datos.estado : null;
}

/**
 * Exige que el subestado elegido sea un valor activo de «Subestados de tarjeta» del estado con que
 * queda la tarjeta. Vacío: la tarjeta queda sin subestado.
 */
async function subestadoDelEstado(
  tx: ClienteDeTransaccion,
  id: string,
  estado: string,
  etiquetas: Map<string, string>,
): Promise<ValorElegido | null> {
  if (id === '') return null;
  const valor = await exigirValorDeCatalogo(tx, {
    clave: 'SUBESTADO_TARJETA',
    id,
    campo: 'subestadoId',
  });
  if (estadoDelSubestado(valor.datos) !== estado) {
    throw new ErrorDeValidacion({
      subestadoId: [
        `«${valor.nombre}» no es un subestado de «${etiquetas.get(estado) ?? estado}». Elija otro.`,
      ],
    });
  }
  return valor;
}

/**
 * El motivo elegido de un catálogo de motivos. Con «Otro», el detalle escrito es obligatorio: de 10 a
 * 500 caracteres (supuesto de T2.2).
 */
export async function motivoDelCatalogo(
  tx: ClienteDeTransaccion,
  clave: ClaveDeCatalogo,
  id: string,
  detalle: string,
): Promise<ValorElegido> {
  const motivo = await exigirValorDeCatalogo(tx, { clave, id, campo: 'motivoId' });
  if (motivo.codigo !== CODIGO_DEL_MOTIVO_OTRO) return motivo;
  if (detalle === '') {
    throw new ErrorDeValidacion({ detalle: ['Con el motivo «Otro», escriba el detalle.'] });
  }
  const problema = validarMotivo(detalle);
  if (problema) throw new ErrorDeValidacion({ detalle: [problema] });
  return motivo;
}

async function nombreDelSubestado(
  tx: ClienteDeTransaccion,
  id: string | null,
): Promise<string | null> {
  if (!id) return null;
  const valor = await tx.itemCatalogo.findUnique({ where: { id }, select: { nombre: true } });
  return valor?.nombre ?? null;
}

type CambioPedido = {
  tarjetaId: string;
  version: number;
  /** Estado al que pasa la tarjeta, o null si desde su estado no hay adónde ir con esta acción. */
  destino: (tarjeta: TarjetaLeida) => EstadoTarjeta | null;
  /** La acción en infinitivo y minúscula, para los mensajes: «bloquear». */
  verbo: string;
  /** La acción en pasado, para la bitácora: «Bloqueó». */
  hecho: string;
  /** Catálogo del motivo, o null si el motivo es solo escrito. */
  catalogoDelMotivo: ClaveDeCatalogo | null;
  motivoId: string | null;
  detalle: string;
  subestadoId: string;
};

/** Cambio de estado manual (docs/05, sección 1.2): lo pide una persona con una acción. */
async function cambiarEstado(
  ctx: ContextoDeServicio,
  pedido: CambioPedido,
  ahora: Date,
): Promise<ResultadoDelCambio> {
  const tarjeta = await tarjetaEnAlcance(ctx, pedido.tarjetaId);
  exigirVersion(tarjeta, pedido.version);
  const etiquetas = await etiquetasDeEstados(ctx.tx);
  const desde = tarjeta.estado;
  const etiquetaDesde = etiquetas.get(desde) ?? desde;

  const hacia = pedido.destino(tarjeta);
  if (!hacia) {
    throw new ErrorDeNegocio(`Una tarjeta «${etiquetaDesde}» no se puede ${pedido.verbo}.`);
  }
  const transicion = await transicionDePersona(
    ctx.tx,
    { desde, hacia, verbo: pedido.verbo },
    etiquetas,
  );
  // Cada transición manual exige su permiso sobre la unidad que custodia la tarjeta.
  const permisoDeLaTransicion = transicion.permisoClave as ClaveDePermiso;
  exigirAlcance(ctx.usuario, permisoDeLaTransicion, tarjeta.unidadCustodia.ruta);

  const motivo =
    pedido.catalogoDelMotivo && pedido.motivoId
      ? await motivoDelCatalogo(ctx.tx, pedido.catalogoDelMotivo, pedido.motivoId, pedido.detalle)
      : null;
  const subestado = await subestadoDelEstado(ctx.tx, pedido.subestadoId, hacia, etiquetas);
  const anula = hacia === 'ANULADA';
  // RN-06: una tarjeta con gastos no se anula, y un borrador sin gastos se anula con ella (T4.2).
  if (anula) {
    await anularBorradoresAlAnular(
      ctx,
      [tarjeta],
      { accion: 'anular la tarjeta', motivo: `Se anuló la tarjeta ${tarjeta.identificador}.` },
      ahora,
    );
  }

  const { count } = await ctx.tx.tarjeta.updateMany({
    where: { id: tarjeta.id, version: pedido.version },
    data: {
      estado: hacia,
      // Solo una tarjeta Bloqueada guarda el estado al que vuelve al desbloquearla (RN-04).
      estadoPrevio: hacia === 'BLOQUEADA' ? desde : null,
      subestadoId: subestado?.id ?? null,
      // Una tarjeta anulada deja de estar a cargo de una persona (docs/05, supuestos de T3.3).
      ...(anula
        ? { responsableCustodiaId: null, fechaEntrega: null, fechaLimiteRendicion: null }
        : {}),
      version: { increment: 1 },
    },
  });
  if (count === 0) throw new ErrorDeConflicto(`Tarjeta ${tarjeta.id}, versión ${pedido.version}`);
  const salida = anula ? await salidaDeLaAsignacion(ctx, tarjeta, pedido.hecho) : null;

  await ctx.tx.movimientoTarjeta.create({
    data: {
      tarjetaId: tarjeta.id,
      tipo: 'CAMBIO_ESTADO',
      estadoAnterior: desde,
      estadoNuevo: hacia,
      subestadoId: subestado?.id ?? null,
      motivoId: motivo?.id ?? null,
      detalle: pedido.detalle === '' ? null : pedido.detalle,
      // Anulada en manos de una persona, la tarjeta deja de estar a su cargo: el movimiento dice de
      // qué unidad y de qué persona sale, como un eslabón de la cadena de custodia (D.6, RN-34).
      ...(anula && tarjeta.responsableCustodiaId
        ? {
            unidadOrigenId: tarjeta.unidadCustodiaId,
            responsableOrigenId: tarjeta.responsableCustodiaId,
          }
        : {}),
      usuarioId: ctx.usuario.id,
      fecha: ahora,
    },
  });

  const subestadoAnterior = await nombreDelSubestado(ctx.tx, tarjeta.subestadoId);
  ctx.anotarEvento({
    descripcion: `${pedido.hecho} la tarjeta ${tarjeta.identificador}`,
    entidadTipo: 'Tarjeta',
    entidadId: tarjeta.id,
    entidadFolio: tarjeta.identificador,
    datosAntes: { estado: etiquetaDesde, subestado: subestadoAnterior, ...salida?.antes },
    datosDespues: {
      estado: etiquetas.get(hacia) ?? hacia,
      subestado: subestado?.nombre ?? null,
      ...salida?.despues,
      ...(motivo ? { motivo: motivo.nombre } : {}),
      ...(pedido.detalle ? { detalle: pedido.detalle } : {}),
    },
  });
  return { id: tarjeta.id, estado: hacia, version: tarjeta.version + 1 };
}

/**
 * Una tarjeta que pasa a Anulada sale de su asignación vigente (RN-06: una Bloqueada que estaba
 * Asignada; corrección de la revisión de T3.2): su fila deja de ser la vigente, y la asignación sigue
 * con sus demás tarjetas, con su versión aumentada. La tarjeta ya dejó de estar a cargo del
 * responsable en el cambio de estado. Deja un evento de la asignación y devuelve lo que cambia en la tarjeta, como valores anterior y
 * nuevo de su evento, o null si no tenía una asignación vigente.
 */
async function salidaDeLaAsignacion(
  ctx: ContextoDeServicio,
  tarjeta: TarjetaLeida,
  hecho: string,
): Promise<{ antes: Record<string, string>; despues: Record<string, null> } | null> {
  const vigente = await ctx.tx.asignacionTarjeta.findFirst({
    where: { tarjetaId: tarjeta.id, activa: true },
    select: { asignacion: { select: { id: true, folio: true } } },
  });
  if (!vigente) return null;
  const { asignacion } = vigente;
  const filas = await ctx.tx.asignacionTarjeta.findMany({
    where: { asignacionId: asignacion.id, activa: true },
    select: { tarjeta: { select: { identificador: true } } },
    orderBy: { tarjeta: { identificador: 'asc' } },
  });
  const vigentes = filas.map((fila) => fila.tarjeta.identificador);
  await ctx.tx.asignacionTarjeta.updateMany({
    where: { tarjetaId: tarjeta.id, activa: true },
    data: { activa: false },
  });
  // La asignación cambió: un diálogo abierto antes (entrega, recepción o anulación) pide recargar
  // en vez de obrar sobre tarjetas que ya no tiene (revisión de T3.3).
  await ctx.tx.asignacion.update({
    where: { id: asignacion.id },
    data: { version: { increment: 1 } },
    select: { id: true },
  });
  ctx.anotarEvento({
    descripcion: `${hecho} la tarjeta ${tarjeta.identificador}, que salió de la asignación ${asignacion.folio}`,
    entidadTipo: 'Asignacion',
    entidadId: asignacion.id,
    entidadFolio: asignacion.folio,
    datosAntes: { tarjetas: vigentes },
    datosDespues: { tarjetas: vigentes.filter((otra) => otra !== tarjeta.identificador) },
  });

  const antes: Record<string, string> = { asignacion: asignacion.folio };
  const despues: Record<string, null> = { asignacion: null };
  if (tarjeta.responsableCustodiaId && tarjeta.fechaEntrega && tarjeta.fechaLimiteRendicion) {
    const persona = await ctx.tx.user.findUniqueOrThrow({
      where: { id: tarjeta.responsableCustodiaId },
      select: { name: true },
    });
    Object.assign(antes, {
      aCargoDe: persona.name,
      fechaDeEntrega: formatearFechaCalendario(tarjeta.fechaEntrega),
      plazoDeRendicion: formatearFechaCalendario(tarjeta.fechaLimiteRendicion),
    });
    Object.assign(despues, { aCargoDe: null, fechaDeEntrega: null, plazoDeRendicion: null });
  }
  return { antes, despues };
}

/** Bloquear (RN-04): desde Disponible o Asignada. Guarda el estado al que volverá. */
export function bloquearTarjeta(
  entrada: Bloqueo,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<ResultadoDelCambio> {
  return cambiarEstado(
    ctx,
    {
      ...entrada,
      destino: () => 'BLOQUEADA',
      verbo: 'bloquear',
      hecho: 'Bloqueó',
      catalogoDelMotivo: 'MOTIVO_BLOQUEO',
    },
    ahora,
  );
}

/** Desbloquear (RN-05): vuelve al estado que guardó el bloqueo. */
export function desbloquearTarjeta(
  entrada: Desbloqueo,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<ResultadoDelCambio> {
  return cambiarEstado(
    ctx,
    {
      ...entrada,
      destino: (tarjeta) => (tarjeta.estado === 'BLOQUEADA' ? tarjeta.estadoPrevio : null),
      verbo: 'desbloquear',
      hecho: 'Desbloqueó',
      catalogoDelMotivo: null,
      motivoId: null,
    },
    ahora,
  );
}

/**
 * Anular (RN-03, RN-06): desde Disponible o Bloqueada, y solo si no tiene gastos (T4.2). Anulada es
 * un estado final.
 */
export function anularTarjeta(
  entrada: Anulacion,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<ResultadoDelCambio> {
  return cambiarEstado(
    ctx,
    {
      ...entrada,
      destino: () => 'ANULADA',
      verbo: 'anular',
      hecho: 'Anuló',
      catalogoDelMotivo: 'MOTIVO_ANULACION',
    },
    ahora,
  );
}

/**
 * «Cambiar subestado» (L.4): cambia o quita el subestado sin cambiar el estado. Los subestados
 * clasifican; no cambian la lógica (docs/05, sección 1.1).
 */
export async function cambiarSubestadoDeTarjeta(
  entrada: CambioDeSubestado,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<ResultadoDelCambio> {
  const tarjeta = await tarjetaEnAlcance(ctx, entrada.tarjetaId);
  exigirVersion(tarjeta, entrada.version);
  if ((tarjeta.subestadoId ?? '') === entrada.subestadoId) {
    throw new ErrorDeValidacion({
      subestadoId: [
        entrada.subestadoId === ''
          ? 'La tarjeta no tiene subestado.'
          : 'La tarjeta ya tiene este subestado. Elija otro.',
      ],
    });
  }
  const etiquetas = await etiquetasDeEstados(ctx.tx);
  const subestado = await subestadoDelEstado(
    ctx.tx,
    entrada.subestadoId,
    tarjeta.estado,
    etiquetas,
  );

  const { count } = await ctx.tx.tarjeta.updateMany({
    where: { id: tarjeta.id, version: entrada.version },
    data: { subestadoId: subestado?.id ?? null, version: { increment: 1 } },
  });
  if (count === 0) throw new ErrorDeConflicto(`Tarjeta ${tarjeta.id}, versión ${entrada.version}`);

  await ctx.tx.movimientoTarjeta.create({
    data: {
      tarjetaId: tarjeta.id,
      tipo: 'CAMBIO_SUBESTADO',
      estadoAnterior: tarjeta.estado,
      estadoNuevo: tarjeta.estado,
      subestadoId: subestado?.id ?? null,
      detalle: entrada.detalle,
      usuarioId: ctx.usuario.id,
      fecha: ahora,
    },
  });

  const subestadoAnterior = await nombreDelSubestado(ctx.tx, tarjeta.subestadoId);
  ctx.anotarEvento({
    descripcion: `Cambió el subestado de la tarjeta ${tarjeta.identificador}`,
    entidadTipo: 'Tarjeta',
    entidadId: tarjeta.id,
    entidadFolio: tarjeta.identificador,
    datosAntes: { subestado: subestadoAnterior },
    datosDespues: { subestado: subestado?.nombre ?? null, detalle: entrada.detalle },
  });
  return { id: tarjeta.id, estado: tarjeta.estado, version: tarjeta.version + 1 };
}

/**
 * Vencimiento (RN-07): la plataforma pasa a Vencida las tarjetas cuyo vencimiento es anterior a hoy
 * en Chile, desde los estados de las transiciones automáticas hacia Vencida (Disponible, Asignada y
 * Bloqueada). Una Bloqueada pierde su estado previo, y toda tarjeta que vence queda sin subestado.
 * Cada una deja su movimiento y su evento de la plataforma en la bitácora. Ejecutarla dos veces no
 * repite nada: la segunda no encuentra tarjetas por vencer.
 */
export async function vencerTarjetas(
  tx: ClienteDeTransaccion,
  ahora: Date,
): Promise<{ vencidas: number }> {
  const hoy = diaEnChileComoFecha(ahora);
  const reglas = await tx.transicionConfig.findMany({
    where: { entidad: 'TARJETA', hacia: 'VENCIDA', automatica: true },
    select: { desde: true },
    orderBy: { desde: 'asc' },
  });
  const etiquetas = await etiquetasDeEstados(tx);
  const vencida = etiquetas.get('VENCIDA') ?? 'Vencida';

  const movimientos: Prisma.MovimientoTarjetaCreateManyInput[] = [];
  const eventos: EventoDeBitacora[] = [];
  for (const { desde } of reglas) {
    if (!esEstadoDeTarjeta(desde)) continue;
    const vencidas = await tx.tarjeta.updateManyAndReturn({
      where: { estado: desde, fechaVencimiento: { lt: hoy } },
      data: { estado: 'VENCIDA', estadoPrevio: null, subestadoId: null, version: { increment: 1 } },
      select: { id: true, identificador: true, fechaVencimiento: true },
    });
    for (const tarjeta of vencidas) {
      const motivo = tarjeta.fechaVencimiento
        ? `Pasó su fecha de vencimiento (${formatearFechaCalendario(tarjeta.fechaVencimiento)}).`
        : 'Pasó su fecha de vencimiento.';
      movimientos.push({
        tarjetaId: tarjeta.id,
        tipo: 'VENCIMIENTO' satisfies TipoMovimientoTarjeta,
        estadoAnterior: desde,
        estadoNuevo: 'VENCIDA',
        detalle: motivo,
        usuarioId: null,
        fecha: ahora,
      });
      eventos.push({
        fecha: ahora,
        usuario: null,
        modulo: 'tarjetas',
        accion: 'CAMBIO_ESTADO',
        resultado: 'OK',
        ip: null,
        agenteUsuario: null,
        descripcion: `Venció la tarjeta ${tarjeta.identificador}`,
        entidadTipo: 'Tarjeta',
        entidadId: tarjeta.id,
        entidadFolio: tarjeta.identificador,
        datosAntes: { estado: etiquetas.get(desde) ?? desde },
        datosDespues: { estado: vencida, motivo },
      });
    }
  }
  for (let inicio = 0; inicio < movimientos.length; inicio += MOVIMIENTOS_POR_LOTE) {
    await tx.movimientoTarjeta.createMany({
      data: movimientos.slice(inicio, inicio + MOVIMIENTOS_POR_LOTE),
    });
  }
  await registrarEnBitacora(tx, eventos);
  return { vencidas: movimientos.length };
}

/** Lo que pide anular un lote de carga (RN-24). */
export type AnulacionDeLasTarjetasDelLote = {
  loteId: string;
  /** Nombre del archivo del lote, para la bitácora. */
  archivo: string;
  motivoId: string;
  detalle: string;
};

/**
 * Anula las tarjetas de un lote de carga (RN-24): cada una que no esté anulada pasa a Anulada con la
 * misma tabla de transiciones que la anulación individual (RN-03, RN-06), con el motivo del catálogo
 * «Motivos de anulación», su movimiento y su evento. Se rechaza completo si alguna tarjeta fue
 * asignada alguna vez, está en un estado desde el que no se anula o está en una unidad fuera del
 * alcance de `tarjetas.cambiar_estado`. El servicio del lote exige antes el alcance sobre el lote.
 */
export async function anularTarjetasDeLote(
  ctx: ContextoDeServicio,
  pedido: AnulacionDeLasTarjetasDelLote,
  ahora: Date,
): Promise<{ motivo: ValorElegido; anuladas: number }> {
  const motivo = await motivoDelCatalogo(
    ctx.tx,
    'MOTIVO_ANULACION',
    pedido.motivoId,
    pedido.detalle,
  );
  const asignada = await ctx.tx.movimientoTarjeta.findFirst({
    where: { tipo: 'ASIGNACION', tarjeta: { loteCargaId: pedido.loteId } },
    select: { tarjeta: { select: { identificador: true } } },
  });
  if (asignada) {
    throw new ErrorDeNegocio(
      `La tarjeta ${asignada.tarjeta.identificador} ya fue asignada: el lote no se puede anular.`,
    );
  }

  const tarjetas = await ctx.tx.tarjeta.findMany({
    where: { loteCargaId: pedido.loteId, estado: { not: 'ANULADA' } },
    select: {
      id: true,
      identificador: true,
      estado: true,
      unidadCustodia: { select: { ruta: true } },
    },
    orderBy: { identificador: 'asc' },
  });
  const reglas = await ctx.tx.transicionConfig.findMany({
    where: { entidad: 'TARJETA' },
    select: {
      regla: true,
      desde: true,
      hacia: true,
      accion: true,
      permisoClave: true,
      automatica: true,
      activa: true,
    },
  });
  const etiquetas = await etiquetasDeEstados(ctx.tx);
  const anulada = etiquetas.get('ANULADA') ?? 'Anulada';

  // Primero se revisan todas: el lote se anula completo o no se anula.
  const porEstado = new Map<EstadoTarjeta, typeof tarjetas>();
  for (const tarjeta of tarjetas) {
    const resultado = buscarTransicion(reglas, tarjeta.estado, 'ANULADA', 'PERSONA');
    if (!resultado.permitida) {
      const accion = reglas.find(
        (regla) => regla.desde === tarjeta.estado && regla.hacia === 'ANULADA',
      )?.accion;
      throw new ErrorDeNegocio(
        `El lote no se puede anular. Tarjeta ${tarjeta.identificador}: ${mensajeDeRechazo(
          resultado.rechazo,
          {
            desde: etiquetas.get(tarjeta.estado) ?? tarjeta.estado,
            hacia: anulada,
            verbo: 'anular',
            accion: accion ?? null,
          },
        )}`,
      );
    }
    const permiso = resultado.transicion.permisoClave as ClaveDePermiso;
    // Sin el permiso de la transición, «sin permiso»; con él, pero no sobre esa unidad, se explica.
    exigirPermiso(ctx.usuario, permiso);
    if (!estaEnAlcance(ctx.usuario, permiso, tarjeta.unidadCustodia.ruta)) {
      throw new ErrorDeNegocio(
        `El lote no se puede anular: la tarjeta ${tarjeta.identificador} está en una unidad fuera de su alcance.`,
      );
    }
    porEstado.set(tarjeta.estado, [...(porEstado.get(tarjeta.estado) ?? []), tarjeta]);
  }

  const movimientos: Prisma.MovimientoTarjetaCreateManyInput[] = [];
  for (const [desde, grupo] of porEstado) {
    // Con el estado leído en la condición: si otra persona cambió una tarjeta, no se pisa su cambio.
    const { count } = await ctx.tx.tarjeta.updateMany({
      where: { id: { in: grupo.map((tarjeta) => tarjeta.id) }, estado: desde },
      data: { estado: 'ANULADA', estadoPrevio: null, subestadoId: null, version: { increment: 1 } },
    });
    if (count !== grupo.length) {
      throw new ErrorDeConflicto(`Lote ${pedido.loteId}: ${count} de ${grupo.length} en ${desde}`);
    }
    for (const tarjeta of grupo) {
      movimientos.push({
        tarjetaId: tarjeta.id,
        tipo: 'CAMBIO_ESTADO' satisfies TipoMovimientoTarjeta,
        estadoAnterior: desde,
        estadoNuevo: 'ANULADA',
        motivoId: motivo.id,
        detalle: pedido.detalle === '' ? null : pedido.detalle,
        referenciaTipo: 'LoteCarga',
        referenciaId: pedido.loteId,
        usuarioId: ctx.usuario.id,
        fecha: ahora,
      });
      ctx.anotarEvento({
        descripcion: `Anuló la tarjeta ${tarjeta.identificador} al anular su lote de carga`,
        entidadTipo: 'Tarjeta',
        entidadId: tarjeta.id,
        entidadFolio: tarjeta.identificador,
        datosAntes: { estado: etiquetas.get(desde) ?? desde },
        datosDespues: {
          estado: anulada,
          motivo: motivo.nombre,
          ...(pedido.detalle ? { detalle: pedido.detalle } : {}),
          lote: pedido.archivo,
        },
      });
    }
  }
  for (let inicio = 0; inicio < movimientos.length; inicio += MOVIMIENTOS_POR_LOTE) {
    await ctx.tx.movimientoTarjeta.createMany({
      data: movimientos.slice(inicio, inicio + MOVIMIENTOS_POR_LOTE),
    });
  }
  return { motivo, anuladas: movimientos.length };
}

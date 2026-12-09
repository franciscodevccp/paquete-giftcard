import type { EstadoTarjeta, Prisma } from '@/generated/prisma/client';
import {
  cantidadDeTarjetas,
  type AnulacionDeAsignacion,
  type AsignacionNueva,
} from '@/lib/asignaciones';
import { CODIGO_DEL_MOTIVO_OTRO } from '@/lib/estados-de-tarjeta';
import { diaEnChileComoFecha } from '@/lib/fechas';
import { formatearFechaCalendario } from '@/lib/formato';
import { perteneceALaUnidadOSuperior } from '@/lib/traspasos';
import { LARGO_MINIMO_DE_MOTIVO } from '@/lib/validaciones';
import type { ClienteDeTransaccion, ContextoDeServicio } from '@/server/acciones/cliente';
import { etiquetaInicial } from '@/server/configuracion/estados';
import {
  ErrorDeConflicto,
  ErrorDeNegocio,
  ErrorDeValidacion,
  ErrorNoEncontrado,
} from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { estaEnAlcance, exigirAlcance } from '@/server/permisos/verificar';

import { exigirValorDeCatalogo, type ValorElegido } from './catalogos';
import { etiquetasDeEstados, motivoDelCatalogo, transicionDePersona } from './estados-de-tarjeta';
import { anularBorradoresAlAnular } from './rendiciones-de-la-tarjeta';

/**
 * Asignación de tarjetas (D.1, D.2, D.4; RN-02, RN-27 a RN-29 y supuestos de T3.2 en
 * docs/05-reglas-de-negocio.md): destina tarjetas Disponibles y sin vencer a un centro de
 * responsabilidad, con un responsable, una finalidad y, si corresponde, un beneficiario por tarjeta.
 * Las tarjetas pasan a Asignada por la tabla de transiciones y quedan en custodia de la unidad del
 * centro. Su anulación (RN-08, RN-33) las devuelve a Disponible en la unidad de origen. Todo va en la
 * transacción de la acción: la asignación con su folio, sus tarjetas, el movimiento de cada una y los
 * eventos de la bitácora.
 */

const PERMISO_PARA_ASIGNAR: ClaveDePermiso = 'asignaciones.crear';
const PERMISO_PARA_ANULAR: ClaveDePermiso = 'asignaciones.anular';

/** Estados de la tarjeta antes y después de asignarla (RN-02). */
const DISPONIBLE: EstadoTarjeta = 'DISPONIBLE';
const ASIGNADA: EstadoTarjeta = 'ASIGNADA';
const VENCIDA: EstadoTarjeta = 'VENCIDA';

export type AsignacionRegistrada = { id: string; folio: string; tarjetas: number };
/** La asignación anulada, sus tarjetas vigentes y cuántas de ellas siguen Vencidas. */
export type AsignacionAnulada = { id: string; folio: string; tarjetas: number; vencidas: number };

type UnidadLeida = { id: string; codigo: string; nombre: string; ruta: string };

const nombreDe = (unidad: { codigo: string; nombre: string }) =>
  `${unidad.codigo} · ${unidad.nombre}`;

/** Etiqueta vigente de un estado de la asignación: el administrador la cambia (L.4). */
export async function etiquetaDeLaAsignacion(
  tx: ClienteDeTransaccion,
  codigo: string,
): Promise<string> {
  const guardado = await tx.estadoConfig.findFirst({
    where: { entidad: 'ASIGNACION', codigo },
    select: { etiqueta: true },
  });
  return guardado?.etiqueta ?? etiquetaInicial('ASIGNACION', codigo);
}

type CambioDeDatos = { antes: Record<string, string>; despues: Record<string, null> };

/**
 * El subestado que pierde cada tarjeta al asignarla o al anular su asignación, como valores
 * anterior y nuevo de su evento (RN-107; corrección de la revisión de T3.2). Lee los nombres en una
 * sola consulta. Una tarjeta sin subestado no suma nada a su evento.
 */
async function subestadosQueSePierden(
  tx: ClienteDeTransaccion,
  tarjetas: readonly { id: string; subestadoId: string | null }[],
): Promise<(tarjetaId: string) => CambioDeDatos> {
  const ids = [
    ...new Set(tarjetas.flatMap(({ subestadoId }) => (subestadoId ? [subestadoId] : []))),
  ];
  const valores =
    ids.length === 0
      ? []
      : await tx.itemCatalogo.findMany({
          where: { id: { in: ids } },
          select: { id: true, nombre: true },
        });
  const nombres = new Map(valores.map(({ id, nombre }) => [id, nombre]));
  const subestadoDe = new Map(tarjetas.map(({ id, subestadoId }) => [id, subestadoId]));
  return (tarjetaId): CambioDeDatos => {
    const subestadoId = subestadoDe.get(tarjetaId);
    const nombre = subestadoId ? nombres.get(subestadoId) : undefined;
    return nombre
      ? { antes: { subestado: nombre }, despues: { subestado: null } }
      : { antes: {}, despues: {} };
  };
}

/**
 * Las tarjetas de la asignación: existen, la unidad que las custodia está en el alcance, es la misma
 * para todas, están Disponibles y no vencieron. Una tarjeta fuera del alcance responde «no
 * encontrado», como si no existiera (docs/08-seguridad.md, sección 3).
 */
async function tarjetasParaAsignar(ctx: ContextoDeServicio, ids: readonly string[], ahora: Date) {
  // Una sola relación por consulta: dentro de la transacción se leen de a una (docs/07, trampas).
  const tarjetas = await ctx.tx.tarjeta.findMany({
    where: { id: { in: [...ids] } },
    select: {
      id: true,
      identificador: true,
      estado: true,
      fechaVencimiento: true,
      montoInicial: true,
      subestadoId: true,
      version: true,
      unidadCustodia: { select: { id: true, codigo: true, nombre: true, ruta: true } },
    },
    orderBy: { identificador: 'asc' },
  });
  const [primera] = tarjetas;
  if (!primera || tarjetas.length !== ids.length) {
    throw new ErrorNoEncontrado(
      `Asignación: ${ids.length - tarjetas.length} tarjetas inexistentes`,
    );
  }
  for (const tarjeta of tarjetas) {
    exigirAlcance(ctx.usuario, PERMISO_PARA_ASIGNAR, tarjeta.unidadCustodia.ruta);
  }

  const origen: UnidadLeida = primera.unidadCustodia;
  const deOtraUnidad = tarjetas.find((tarjeta) => tarjeta.unidadCustodia.id !== origen.id);
  if (deOtraUnidad) {
    throw new ErrorDeValidacion({
      tarjetas: [
        `Las tarjetas de una asignación deben estar en la misma unidad: ${deOtraUnidad.identificador} está en ${nombreDe(deOtraUnidad.unidadCustodia)}.`,
      ],
    });
  }

  const noDisponible = tarjetas.find((tarjeta) => tarjeta.estado !== DISPONIBLE);
  if (noDisponible) {
    const etiquetas = await etiquetasDeEstados(ctx.tx);
    const etiqueta = (codigo: string) => etiquetas.get(codigo) ?? codigo;
    throw new ErrorDeNegocio(
      `La tarjeta ${noDisponible.identificador} está «${etiqueta(noDisponible.estado)}»: solo se asignan tarjetas «${etiqueta(DISPONIBLE)}».`,
    );
  }

  // RN-02: sin vencer. Una tarjeta que vence hoy todavía se asigna; la tarea diaria la vence mañana.
  const hoy = diaEnChileComoFecha(ahora);
  const vencida = tarjetas.find(
    (tarjeta) => tarjeta.fechaVencimiento !== null && tarjeta.fechaVencimiento < hoy,
  );
  if (vencida?.fechaVencimiento) {
    throw new ErrorDeNegocio(
      `La tarjeta ${vencida.identificador} venció el ${formatearFechaCalendario(vencida.fechaVencimiento)}: no se puede asignar.`,
    );
  }
  return { tarjetas, origen };
}

/**
 * El centro de responsabilidad (D.1): activo, de una unidad activa del alcance, que es la unidad de
 * origen o una que depende de ella (supuesto de T3.2). Su unidad es la de destino. Uno fuera del
 * alcance tiene el mismo error que uno que no existe.
 */
async function centroDeLaAsignacion(ctx: ContextoDeServicio, id: string, origen: UnidadLeida) {
  const centro = await ctx.tx.centroResponsabilidad.findUnique({
    where: { id },
    select: {
      id: true,
      codigo: true,
      nombre: true,
      activo: true,
      unidad: { select: { id: true, codigo: true, nombre: true, ruta: true, activa: true } },
    },
  });
  if (!centro || !estaEnAlcance(ctx.usuario, PERMISO_PARA_ASIGNAR, centro.unidad.ruta)) {
    throw new ErrorDeValidacion({ centroId: ['Elija el centro de responsabilidad de la lista.'] });
  }
  if (!centro.activo || !centro.unidad.activa) {
    throw new ErrorDeValidacion({
      centroId: [
        `El centro de responsabilidad ${centro.codigo} está desactivado. Elija uno activo.`,
      ],
    });
  }
  if (!centro.unidad.ruta.startsWith(origen.ruta)) {
    throw new ErrorDeValidacion({
      centroId: [
        `El centro de responsabilidad debe ser de la unidad que custodia las tarjetas (${nombreDe(origen)}) o de una unidad que dependa de ella.`,
      ],
    });
  }
  return centro;
}

/**
 * El responsable (D.2): un usuario activo, con su unidad principal en el alcance, que pertenece a la
 * unidad de destino o a una superior (supuesto de T3.2). Uno fuera del alcance tiene el mismo error
 * que uno que no existe.
 */
async function responsableDeLaAsignacion(
  ctx: ContextoDeServicio,
  id: string,
  destino: UnidadLeida,
): Promise<{ id: string; nombre: string }> {
  const usuario = await ctx.tx.user.findUnique({
    where: { id },
    select: { id: true, name: true, estado: true, unidadPrincipal: { select: { ruta: true } } },
  });
  if (!usuario || !estaEnAlcance(ctx.usuario, PERMISO_PARA_ASIGNAR, usuario.unidadPrincipal.ruta)) {
    throw new ErrorDeValidacion({ responsableId: ['Elija al responsable de la lista.'] });
  }
  if (usuario.estado !== 'ACTIVO') {
    throw new ErrorDeValidacion({
      responsableId: [`${usuario.name} no tiene la cuenta activa. Elija a otra persona.`],
    });
  }
  if (!perteneceALaUnidadOSuperior(usuario.unidadPrincipal.ruta, destino.ruta)) {
    throw new ErrorDeValidacion({
      responsableId: [
        `El responsable debe pertenecer a la unidad del centro de responsabilidad (${nombreDe(destino)}) o a una unidad superior.`,
      ],
    });
  }
  return { id: usuario.id, nombre: usuario.name };
}

/**
 * La finalidad (D.4, RN-28): un valor activo de «Finalidades de asignación». Con «Otro», el detalle
 * es obligatorio, de 10 a 500 caracteres (supuesto de T3.2).
 */
async function finalidadDeLaAsignacion(
  tx: ClienteDeTransaccion,
  id: string,
  detalle: string,
): Promise<ValorElegido> {
  const finalidad = await exigirValorDeCatalogo(tx, {
    clave: 'FINALIDAD_ASIGNACION',
    id,
    campo: 'finalidadId',
  });
  if (finalidad.codigo !== CODIGO_DEL_MOTIVO_OTRO) return finalidad;
  if (detalle === '') {
    throw new ErrorDeValidacion({
      finalidadDetalle: ['Con la finalidad «Otro», escriba el detalle.'],
    });
  }
  if (detalle.length < LARGO_MINIMO_DE_MOTIVO) {
    throw new ErrorDeValidacion({
      finalidadDetalle: [`El detalle debe tener al menos ${LARGO_MINIMO_DE_MOTIVO} caracteres.`],
    });
  }
  return finalidad;
}

/**
 * El beneficiario de cada tarjeta (D.2; supuesto S-02), por su código interno. Cada residencia o
 * programa numera a los suyos: el código se busca en la unidad de destino y, si no está, se registra
 * allí, con su evento (corrección de la revisión de T3.2). Uno desactivado se rechaza. Devuelve el
 * identificador de cada código.
 */
async function beneficiariosDeLasTarjetas(
  ctx: ContextoDeServicio,
  tarjetas: AsignacionNueva['tarjetas'],
  destino: UnidadLeida,
): Promise<Map<string, string>> {
  const codigos = [...new Set(tarjetas.map((tarjeta) => tarjeta.beneficiario))].filter(
    (codigo) => codigo !== '',
  );
  if (codigos.length === 0) return new Map();
  // Si otra asignación registra el mismo código a la vez, la inserción espera y no lo repite: solo
  // vuelven los que esta asignación registró.
  const nuevos = await ctx.tx.beneficiario.createManyAndReturn({
    data: codigos.map((codigo) => ({ codigo, unidadId: destino.id, creadoPorId: ctx.usuario.id })),
    skipDuplicates: true,
    select: { id: true, codigo: true },
  });
  for (const nuevo of nuevos) {
    ctx.anotarEvento({
      descripcion: `Registró el beneficiario ${nuevo.codigo} en ${nombreDe(destino)}`,
      entidadTipo: 'Beneficiario',
      entidadId: nuevo.id,
      entidadFolio: nuevo.codigo,
      datosDespues: { codigo: nuevo.codigo, unidad: nombreDe(destino) },
    });
  }
  const registrados = await ctx.tx.beneficiario.findMany({
    where: { unidadId: destino.id, codigo: { in: codigos } },
    select: { id: true, codigo: true, activo: true },
  });
  const desactivados = new Set(
    registrados.filter((beneficiario) => !beneficiario.activo).map(({ codigo }) => codigo),
  );
  if (desactivados.size > 0) {
    const campos: Record<string, string[]> = {};
    tarjetas.forEach((tarjeta, indice) => {
      if (desactivados.has(tarjeta.beneficiario)) {
        campos[`tarjetas.${indice}.beneficiario`] = [
          `El beneficiario ${tarjeta.beneficiario} está desactivado.`,
        ];
      }
    });
    throw new ErrorDeValidacion(campos);
  }
  return new Map(registrados.map((beneficiario) => [beneficiario.codigo, beneficiario.id]));
}

/** «Confirmar asignación» (D.1, D.2, D.4; RN-02, RN-27 a RN-29). */
export async function crearAsignacion(
  entrada: AsignacionNueva,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<AsignacionRegistrada> {
  const { tarjetas, origen } = await tarjetasParaAsignar(
    ctx,
    entrada.tarjetas.map((tarjeta) => tarjeta.tarjetaId),
    ahora,
  );
  const etiquetas = await etiquetasDeEstados(ctx.tx);
  const transicion = await transicionDePersona(
    ctx.tx,
    { desde: DISPONIBLE, hacia: ASIGNADA, verbo: 'asignar' },
    etiquetas,
  );
  // RN-02: el permiso de la transición sobre la unidad que custodia las tarjetas.
  exigirAlcance(ctx.usuario, transicion.permisoClave as ClaveDePermiso, origen.ruta);

  const centro = await centroDeLaAsignacion(ctx, entrada.centroId, origen);
  const destino: UnidadLeida = centro.unidad;
  const responsable = await responsableDeLaAsignacion(ctx, entrada.responsableId, destino);
  const detalle = entrada.finalidadDetalle;
  const finalidad = await finalidadDeLaAsignacion(ctx.tx, entrada.finalidadId, detalle);
  const beneficiarios = await beneficiariosDeLasTarjetas(ctx, entrada.tarjetas, destino);
  const beneficiarioDe = new Map(
    entrada.tarjetas.map((tarjeta) => [tarjeta.tarjetaId, tarjeta.beneficiario]),
  );
  const subestadoQuePierde = await subestadosQueSePierden(ctx.tx, tarjetas);

  // Con la versión, el estado y la custodia leídos en la condición: si otra persona cambió una
  // tarjeta mientras tanto, la asignación completa se rechaza y no pisa su cambio.
  const { count } = await ctx.tx.tarjeta.updateMany({
    where: {
      OR: tarjetas.map(({ id, version }) => ({ id, version })),
      estado: DISPONIBLE,
      unidadCustodiaId: origen.id,
    },
    data: {
      estado: ASIGNADA,
      estadoPrevio: null,
      // Un cambio de estado sin subestado elegido lo quita (docs/05, sección 1.2).
      subestadoId: null,
      unidadCustodiaId: destino.id,
      version: { increment: 1 },
    },
  });
  if (count !== tarjetas.length) {
    throw new ErrorDeConflicto(`Asignación: ${count} de ${tarjetas.length} tarjetas sin cambios`);
  }

  // El folio lo pone la base (ASG-AAAA-NNNNNN, con el año de la fecha de asignación en Chile).
  const asignacion = await ctx.tx.asignacion.create({
    data: {
      centroResponsabilidadId: centro.id,
      unidadOrigenId: origen.id,
      unidadDestinoId: destino.id,
      responsableId: responsable.id,
      finalidadId: finalidad.id,
      finalidadDetalle: detalle === '' ? null : detalle,
      fechaAsignacion: ahora,
      creadoPorId: ctx.usuario.id,
    },
    select: { id: true, folio: true },
  });
  const codigoDe = (tarjetaId: string) => beneficiarioDe.get(tarjetaId) ?? '';
  await ctx.tx.asignacionTarjeta.createMany({
    data: tarjetas.map((tarjeta) => ({
      asignacionId: asignacion.id,
      tarjetaId: tarjeta.id,
      beneficiarioId: beneficiarios.get(codigoDe(tarjeta.id)) ?? null,
      monto: tarjeta.montoInicial,
    })),
  });

  // El eslabón de cada tarjeta en su historial y en la cadena de custodia (C.9, D.6).
  await ctx.tx.movimientoTarjeta.createMany({
    data: tarjetas.map((tarjeta): Prisma.MovimientoTarjetaCreateManyInput => ({
      tarjetaId: tarjeta.id,
      tipo: 'ASIGNACION',
      estadoAnterior: DISPONIBLE,
      estadoNuevo: ASIGNADA,
      subestadoId: null,
      monto: tarjeta.montoInicial,
      unidadOrigenId: origen.id,
      unidadDestinoId: destino.id,
      responsableDestinoId: responsable.id,
      motivoId: finalidad.id,
      detalle: detalle === '' ? null : detalle,
      referenciaTipo: 'Asignacion',
      referenciaId: asignacion.id,
      usuarioId: ctx.usuario.id,
      fecha: ahora,
    })),
  });

  const conBeneficiario = tarjetas.filter((tarjeta) => codigoDe(tarjeta.id) !== '');
  ctx.anotarEvento({
    descripcion: `Registró la asignación ${asignacion.folio}: ${cantidadDeTarjetas(tarjetas.length)} al centro de responsabilidad ${centro.codigo}, con ${responsable.nombre} como responsable`,
    entidadTipo: 'Asignacion',
    entidadId: asignacion.id,
    entidadFolio: asignacion.folio,
    datosDespues: {
      folio: asignacion.folio,
      centroDeResponsabilidad: `${centro.codigo} · ${centro.nombre}`,
      unidadDeOrigen: nombreDe(origen),
      unidadDeDestino: nombreDe(destino),
      responsable: responsable.nombre,
      finalidad: finalidad.nombre,
      ...(detalle ? { detalle } : {}),
      tarjetas: tarjetas.map((tarjeta) => tarjeta.identificador),
      ...(conBeneficiario.length > 0
        ? {
            beneficiarios: Object.fromEntries(
              conBeneficiario.map((tarjeta) => [tarjeta.identificador, codigoDe(tarjeta.id)]),
            ),
          }
        : {}),
    },
  });
  for (const tarjeta of tarjetas) {
    const subestado = subestadoQuePierde(tarjeta.id);
    ctx.anotarEvento({
      descripcion: `Asignó la tarjeta ${tarjeta.identificador} con la asignación ${asignacion.folio}`,
      entidadTipo: 'Tarjeta',
      entidadId: tarjeta.id,
      entidadFolio: tarjeta.identificador,
      datosAntes: {
        estado: etiquetas.get(DISPONIBLE) ?? DISPONIBLE,
        ...subestado.antes,
        unidadCustodia: nombreDe(origen),
      },
      datosDespues: {
        estado: etiquetas.get(ASIGNADA) ?? ASIGNADA,
        ...subestado.despues,
        unidadCustodia: nombreDe(destino),
        asignacion: asignacion.folio,
        responsable: responsable.nombre,
        finalidad: finalidad.nombre,
      },
    });
  }
  return { id: asignacion.id, folio: asignacion.folio, tarjetas: tarjetas.length };
}

/**
 * «Anular asignación» (RN-08, RN-33): las tarjetas vuelven a Disponible, sin subestado y en custodia
 * de la unidad de origen, y la asignación deja de ser la vigente. Exige `asignaciones.anular` sobre
 * la unidad de origen; fuera de ella responde «no encontrado». Sus tarjetas deben estar Asignadas, o
 * Vencidas, en la unidad de destino: una Vencida vuelve a la unidad de origen y sigue Vencida
 * (revisión de T3.3). Desde T3.3 se anula también una asignación Entregada o Recibida: sus tarjetas
 * dejan de estar a cargo del responsable y pierden la fecha de entrega y la fecha límite de
 * rendición. Desde T4.2, ninguna de sus tarjetas puede tener gastos, y un borrador de rendición sin
 * gastos se anula con la asignación.
 */
export async function anularAsignacion(
  entrada: AnulacionDeAsignacion,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<AsignacionAnulada> {
  const asignacion = await ctx.tx.asignacion.findUnique({
    where: { id: entrada.asignacionId },
    select: {
      id: true,
      folio: true,
      estado: true,
      version: true,
      unidadDestinoId: true,
      responsableId: true,
      fechaEntrega: true,
      fechaLimiteRendicion: true,
      unidadOrigen: { select: { id: true, codigo: true, nombre: true, ruta: true } },
    },
  });
  if (!asignacion) throw new ErrorNoEncontrado(`Asignación ${entrada.asignacionId} inexistente`);
  exigirAlcance(ctx.usuario, PERMISO_PARA_ANULAR, asignacion.unidadOrigen.ruta);
  if (asignacion.version !== entrada.version) {
    throw new ErrorDeConflicto(`Asignación ${asignacion.id}, versión ${entrada.version}`);
  }
  if (asignacion.estado === 'ANULADA') {
    throw new ErrorDeNegocio('La asignación ya está anulada.');
  }
  const motivo = await motivoDelCatalogo(
    ctx.tx,
    'MOTIVO_ANULACION_ASIGNACION',
    entrada.motivoId,
    entrada.detalle,
  );

  const vigentes = await ctx.tx.asignacionTarjeta.findMany({
    where: { asignacionId: asignacion.id, activa: true },
    select: { tarjetaId: true },
  });
  const tarjetas = await ctx.tx.tarjeta.findMany({
    where: { id: { in: vigentes.map((fila) => fila.tarjetaId) } },
    select: {
      id: true,
      identificador: true,
      estado: true,
      subestadoId: true,
      version: true,
      unidadCustodia: { select: { id: true, codigo: true, nombre: true, ruta: true } },
    },
    orderBy: { identificador: 'asc' },
  });
  const etiquetas = await etiquetasDeEstados(ctx.tx);
  const etiqueta = (codigo: string) => etiquetas.get(codigo) ?? codigo;
  // Las Asignadas vuelven a Disponible y las Vencidas siguen Vencidas: una tarjeta que vence antes de
  // entregarse no deja la asignación sin salida (revisión de T3.3). Una Bloqueada se desbloquea antes.
  const otra = tarjetas.find(({ estado }) => estado !== ASIGNADA && estado !== VENCIDA);
  if (otra) {
    throw new ErrorDeNegocio(
      otra.estado === 'BLOQUEADA'
        ? `La tarjeta ${otra.identificador} está «${etiqueta(otra.estado)}»: desbloquéela antes de anular la asignación.`
        : `La tarjeta ${otra.identificador} está «${etiqueta(otra.estado)}»: solo se anula una asignación cuyas tarjetas están «${etiqueta(ASIGNADA)}» o «${etiqueta(VENCIDA)}».`,
    );
  }
  const [unaTarjeta] = tarjetas;
  if (!unaTarjeta) throw new ErrorDeNegocio('La asignación no tiene tarjetas vigentes.');
  // RN-33: si una tarjeta tiene gastos, la asignación no se anula; un borrador sin gastos se anula
  // con ella (T4.2).
  await anularBorradoresAlAnular(
    ctx,
    tarjetas,
    { accion: 'anular la asignación', motivo: `Se anuló la asignación ${asignacion.folio}.` },
    ahora,
  );
  const asignadas = tarjetas.filter(({ estado }) => estado === ASIGNADA);
  const vencidas = tarjetas.filter(({ estado }) => estado === VENCIDA);
  if (asignadas.length > 0) {
    const transicion = await transicionDePersona(
      ctx.tx,
      { desde: ASIGNADA, hacia: DISPONIBLE, verbo: 'devolver a disponible' },
      etiquetas,
    );
    // RN-08: el permiso de la transición sobre la unidad que custodia cada tarjeta.
    for (const tarjeta of asignadas) {
      exigirAlcance(
        ctx.usuario,
        transicion.permisoClave as ClaveDePermiso,
        tarjeta.unidadCustodia.ruta,
      );
    }
  }
  const origen: UnidadLeida = asignacion.unidadOrigen;
  const destino: UnidadLeida = unaTarjeta.unidadCustodia;
  // Si se entregó (T3.3), las tarjetas dejan de estar a cargo del responsable.
  const entrega = await entregaQueTermina(ctx.tx, asignacion);
  const subestadoQuePierde = await subestadosQueSePierden(ctx.tx, asignadas);

  // Todas vuelven a la unidad de origen, sin persona a cargo, fecha de entrega ni plazo.
  const vuelven = {
    unidadCustodiaId: origen.id,
    responsableCustodiaId: null,
    fechaEntrega: null,
    fechaLimiteRendicion: null,
    version: { increment: 1 },
  };
  let cambiadas = 0;
  for (const [grupo, estado, data] of [
    [
      asignadas,
      ASIGNADA,
      { ...vuelven, estado: DISPONIBLE, estadoPrevio: null, subestadoId: null },
    ],
    [vencidas, VENCIDA, vuelven],
  ] as const) {
    if (grupo.length === 0) continue;
    const { count } = await ctx.tx.tarjeta.updateMany({
      where: {
        OR: grupo.map(({ id, version }) => ({ id, version })),
        estado,
        unidadCustodiaId: asignacion.unidadDestinoId,
      },
      data,
    });
    cambiadas += count;
  }
  if (cambiadas !== tarjetas.length) {
    throw new ErrorDeConflicto(`Anulación: ${cambiadas} de ${tarjetas.length} tarjetas cambiadas`);
  }
  await ctx.tx.asignacionTarjeta.updateMany({
    where: { asignacionId: asignacion.id, activa: true },
    data: { activa: false },
  });
  const detalle = entrada.detalle === '' ? null : entrada.detalle;
  const anulada = await ctx.tx.asignacion.updateMany({
    where: { id: asignacion.id, version: asignacion.version },
    data: {
      estado: 'ANULADA',
      motivoAnulacionId: motivo.id,
      detalleAnulacion: detalle,
      anuladaEn: ahora,
      anuladaPorId: ctx.usuario.id,
      version: { increment: 1 },
    },
  });
  if (anulada.count === 0) {
    throw new ErrorDeConflicto(`Asignación ${asignacion.id}, versión ${asignacion.version}`);
  }

  await ctx.tx.movimientoTarjeta.createMany({
    data: tarjetas.map((tarjeta): Prisma.MovimientoTarjetaCreateManyInput => ({
      tarjetaId: tarjeta.id,
      tipo: 'ANULACION_ASIGNACION',
      estadoAnterior: tarjeta.estado,
      estadoNuevo: tarjeta.estado === VENCIDA ? VENCIDA : DISPONIBLE,
      subestadoId: tarjeta.estado === VENCIDA ? tarjeta.subestadoId : null,
      unidadOrigenId: tarjeta.unidadCustodia.id,
      unidadDestinoId: origen.id,
      responsableOrigenId: asignacion.responsableId,
      motivoId: motivo.id,
      detalle,
      referenciaTipo: 'Asignacion',
      referenciaId: asignacion.id,
      usuarioId: ctx.usuario.id,
      fecha: ahora,
    })),
  });

  const [estadoAntes, estadoDespues] = [
    await etiquetaDeLaAsignacion(ctx.tx, asignacion.estado),
    await etiquetaDeLaAsignacion(ctx.tx, 'ANULADA'),
  ];
  ctx.anotarEvento({
    descripcion: `Anuló la asignación ${asignacion.folio}: ${tarjetas.length === 1 ? '1 tarjeta volvió' : `${cantidadDeTarjetas(tarjetas.length)} volvieron`} a ${origen.codigo}`,
    entidadTipo: 'Asignacion',
    entidadId: asignacion.id,
    entidadFolio: asignacion.folio,
    datosAntes: { estado: estadoAntes },
    datosDespues: {
      estado: estadoDespues,
      motivo: motivo.nombre,
      ...(detalle ? { detalle } : {}),
    },
  });
  for (const tarjeta of tarjetas) {
    const subestado = subestadoQuePierde(tarjeta.id);
    ctx.anotarEvento({
      descripcion: `Anuló la asignación ${asignacion.folio} de la tarjeta ${tarjeta.identificador}`,
      entidadTipo: 'Tarjeta',
      entidadId: tarjeta.id,
      entidadFolio: tarjeta.identificador,
      datosAntes: {
        estado: etiqueta(tarjeta.estado),
        ...subestado.antes,
        unidadCustodia: nombreDe(destino),
        ...(entrega?.antes ?? {}),
      },
      datosDespues: {
        estado: etiqueta(tarjeta.estado === VENCIDA ? VENCIDA : DISPONIBLE),
        ...subestado.despues,
        unidadCustodia: nombreDe(origen),
        motivo: motivo.nombre,
        ...(entrega?.despues ?? {}),
      },
    });
  }
  return {
    id: asignacion.id,
    folio: asignacion.folio,
    tarjetas: tarjetas.length,
    vencidas: vencidas.length,
  };
}

/**
 * Lo que la anulación quita a las tarjetas de una asignación entregada (T3.3): la persona a cargo,
 * la fecha de entrega y la fecha límite de rendición, como valores anterior y nuevo de sus eventos
 * (RN-107). Null si la asignación no se entregó.
 */
async function entregaQueTermina(
  tx: ClienteDeTransaccion,
  asignacion: {
    responsableId: string;
    fechaEntrega: Date | null;
    fechaLimiteRendicion: Date | null;
  },
): Promise<CambioDeDatos | null> {
  if (!asignacion.fechaEntrega || !asignacion.fechaLimiteRendicion) return null;
  const responsable = await tx.user.findUniqueOrThrow({
    where: { id: asignacion.responsableId },
    select: { name: true },
  });
  return {
    antes: {
      aCargoDe: responsable.name,
      fechaDeEntrega: formatearFechaCalendario(asignacion.fechaEntrega),
      plazoDeRendicion: formatearFechaCalendario(asignacion.fechaLimiteRendicion),
    },
    despues: { aCargoDe: null, fechaDeEntrega: null, plazoDeRendicion: null },
  };
}

import { z } from 'zod';

import type { Prisma, TipoMovimientoTarjeta } from '@/generated/prisma/client';
import {
  etiquetaDeCuenta,
  etiquetaDeImputacion,
  etiquetaDeOrigen,
  etiquetaDeProveedor,
} from '@/lib/catalogos-de-adquisicion';
import {
  buscarTransicion,
  CODIGO_DEL_MOTIVO_OTRO,
  TIPOS_DE_MOVIMIENTO,
  type ReglaDeTransicion,
} from '@/lib/estados-de-tarjeta';
import type { TonoDeEstado } from '@/lib/estados';
import { diaEnChileComoFecha } from '@/lib/fechas';
import { formatearFechaCalendario, formatearMonto } from '@/lib/formato';
import type { ConfiguracionDeListado, ParametrosDeListado } from '@/lib/listados';
import { REGIONES } from '@/lib/regiones';
import { saldoDisponible } from '@/lib/saldos';
import {
  aTextoDeDia,
  ESTADOS_QUE_SE_EDITAN,
  ESTADOS_SIN_AJUSTE_DE_MONTO,
  impedimentoParaEditar,
} from '@/lib/tarjetas';
import { db } from '@/server/db';
import type { ClaveDeCatalogo } from '@/server/configuracion/catalogos';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import {
  estaEnAlcance,
  exigirPermiso,
  tienePermiso,
  unidadesEnAlcance,
} from '@/server/permisos/verificar';

import {
  opcionesDeProveedores,
  type OpcionDeCatalogoDeAdquisicion,
} from './catalogos-de-adquisicion';
import type { DatosDeLaEntrega } from './asignaciones';
import { etiquetasDeEstados, type EtiquetaDeEstado } from './estados';
import { tarjetasVisibles } from './visibilidad-de-tarjetas';

/**
 * Lecturas de la ficha de una tarjeta (A.2, C.5, C.8, C.9): su encabezado, las acciones que el
 * usuario puede hacer en su estado, su resumen, su trazabilidad y su historial de movimientos. Ver la
 * ficha exige `tarjetas.ver` sobre la unidad que custodia la tarjeta (docs/03-roles-y-permisos.md,
 * «Reglas de alcance»); fuera del alcance, la tarjeta no existe para el usuario. El listado está en
 * ./listado-de-tarjetas.ts.
 */

const PERMISO_PARA_VER = 'tarjetas.ver';
const PERMISO_PARA_CAMBIAR = 'tarjetas.cambiar_estado';
const PERMISO_PARA_EDITAR: ClaveDePermiso = 'tarjetas.editar';
const PERMISO_PARA_AJUSTAR: ClaveDePermiso = 'tarjetas.ajustar_monto';
const PERMISO_PARA_ASIGNAR: ClaveDePermiso = 'asignaciones.crear';
const PERMISO_PARA_VER_ASIGNACIONES: ClaveDePermiso = 'asignaciones.ver';

/** El identificador llega desde la URL: si no es un UUID, la tarjeta no existe. */
function esIdentificador(id: string): boolean {
  return z.uuid().safeParse(id).success;
}

/**
 * La tarjeta, si existe y el usuario la ve: la custodia una unidad de su alcance o una de ellas la
 * custodió antes (desde T3.1). Las acciones se ofrecen solo sobre la unidad que la custodia.
 */
function tarjetaVisible(usuario: ContextoDeUsuario, id: string): Prisma.TarjetaWhereInput {
  return { AND: [{ id }, tarjetasVisibles(usuario, PERMISO_PARA_VER)] };
}

/** Identificador de una tarjeta que el usuario ve, o null si no existe o está fuera de su alcance. */
export async function buscarTarjetaVisible(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<{ id: string; identificador: string } | null> {
  if (!esIdentificador(id)) return null;
  return db.tarjeta.findFirst({
    where: tarjetaVisible(usuario, id),
    select: { id: true, identificador: true },
  });
}

export type OpcionDeMotivo = { valor: string; etiqueta: string; exigeDetalle: boolean };
export type OpcionDeSubestado = { valor: string; etiqueta: string };

/** Lo que necesita cada diálogo de la ficha que cambia el estado. Null si no se ofrece. */
type AccionesDeEstado = {
  bloquear: { motivos: OpcionDeMotivo[]; subestados: OpcionDeSubestado[] } | null;
  desbloquear: { estadoAlQueVuelve: string; subestados: OpcionDeSubestado[] } | null;
  anular: { motivos: OpcionDeMotivo[]; subestados: OpcionDeSubestado[] } | null;
  cambiarSubestado: { subestados: OpcionDeSubestado[] } | null;
};

/** Las acciones de la ficha. El servidor vuelve a comprobar cada una al ejecutarla. */
export type AccionesDeTarjeta = AccionesDeEstado & {
  /**
   * «Editar» (C.5): la tarjeta está Disponible o Bloqueada, nunca fue asignada y el usuario tiene
   * `tarjetas.editar` sobre la unidad que la custodia.
   */
  editar: boolean;
  /**
   * «Ajustar monto» (C.5, RN-16): la tarjeta ya fue asignada, su estado admite el ajuste y el
   * usuario tiene `tarjetas.ajustar_monto` sobre la unidad que la custodia.
   */
  ajustarMonto: { montoActual: number } | null;
  /**
   * «Asignar» (D.1, RN-02; desde T3.2): la tarjeta está Disponible y sin vencer, la transición está
   * habilitada y el usuario tiene `asignaciones.crear` sobre la unidad que la custodia. Es el enlace al
   * asistente de asignación, con la tarjeta elegida.
   */
  asignar: string | null;
};

export type FichaDeTarjeta = {
  id: string;
  identificador: string;
  version: number;
  montoInicial: number;
  /**
   * Saldo disponible (RN-69): el monto asignado menos lo transferido, lo gastado y lo reintegrado.
   * Mientras no existan gastos ni reintegros (fases 4 y 6), es igual al monto asignado.
   */
  saldoDisponible: number;
  fechaVencimiento: Date | null;
  estado: { codigo: string } & EtiquetaDeEstado;
  subestado: { id: string; nombre: string } | null;
  unidad: { codigo: string; nombre: string };
  /** La persona que tiene la tarjeta desde la entrega (D.3, RN-30), o null si no se entregó. */
  aCargoDe: string | null;
  acciones: AccionesDeTarjeta;
};

/** Valores activos de un catálogo de motivos, en su orden. «Otro» exige el detalle escrito. */
async function motivosDe(clave: ClaveDeCatalogo): Promise<OpcionDeMotivo[]> {
  const valores = await db.itemCatalogo.findMany({
    where: { catalogo: { clave }, activo: true },
    orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
    select: { id: true, codigo: true, nombre: true },
  });
  return valores.map(({ id, codigo, nombre }) => ({
    valor: id,
    etiqueta: nombre,
    exigeDetalle: codigo === CODIGO_DEL_MOTIVO_OTRO,
  }));
}

/**
 * Motivos de un catálogo para el diálogo de otra pantalla, con el permiso de esa pantalla: «Anular
 * lote» en la carga masiva (T2.3).
 */
export async function motivosParaElegir(
  usuario: ContextoDeUsuario,
  permiso: ClaveDePermiso,
  clave: ClaveDeCatalogo,
): Promise<OpcionDeMotivo[]> {
  exigirPermiso(usuario, permiso);
  return motivosDe(clave);
}

/** Subestados activos de cada estado de la tarjeta, en su orden. */
async function subestadosPorEstado(): Promise<Map<string, OpcionDeSubestado[]>> {
  const valores = await db.itemCatalogo.findMany({
    where: { catalogo: { clave: 'SUBESTADO_TARJETA' }, activo: true },
    orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
    select: { id: true, nombre: true, datos: true },
  });
  const porEstado = new Map<string, OpcionDeSubestado[]>();
  for (const { id, nombre, datos } of valores) {
    const estado =
      datos !== null && typeof datos === 'object' && !Array.isArray(datos) ? datos.estado : null;
    if (typeof estado !== 'string') continue;
    porEstado.set(estado, [...(porEstado.get(estado) ?? []), { valor: id, etiqueta: nombre }]);
  }
  return porEstado;
}

/**
 * Acciones que se ofrecen en la ficha: las transiciones manuales habilitadas desde el estado de la
 * tarjeta, si el usuario tiene `tarjetas.cambiar_estado` sobre la unidad que la custodia. El
 * servidor las vuelve a comprobar todas al ejecutarlas.
 */
async function accionesPosibles(
  usuario: ContextoDeUsuario,
  tarjeta: {
    estado: string;
    estadoPrevio: string | null;
    subestadoId: string | null;
    ruta: string;
  },
  etiquetas: Map<string, EtiquetaDeEstado>,
): Promise<AccionesDeEstado> {
  const ninguna = { bloquear: null, desbloquear: null, anular: null, cambiarSubestado: null };
  if (!estaEnAlcance(usuario, PERMISO_PARA_CAMBIAR, tarjeta.ruta)) return ninguna;

  const [reglas, subestados]: [ReglaDeTransicion[], Map<string, OpcionDeSubestado[]>] =
    await Promise.all([
      db.transicionConfig.findMany({
        where: { entidad: 'TARJETA', automatica: false },
        select: {
          regla: true,
          desde: true,
          hacia: true,
          accion: true,
          permisoClave: true,
          automatica: true,
          activa: true,
        },
      }),
      subestadosPorEstado(),
    ]);
  /** La transición existe, está habilitada y la hace el permiso que el usuario ya tiene. */
  const permite = (hacia: string | null): hacia is string => {
    if (!hacia) return false;
    const resultado = buscarTransicion(reglas, tarjeta.estado, hacia, 'PERSONA');
    return resultado.permitida && resultado.transicion.permisoClave === PERMISO_PARA_CAMBIAR;
  };
  const subestadosDe = (estado: string) => subestados.get(estado) ?? [];

  const estadoAlQueVuelve = tarjeta.estado === 'BLOQUEADA' ? tarjeta.estadoPrevio : null;
  const [motivosDeBloqueo, motivosDeAnulacion] = await Promise.all([
    permite('BLOQUEADA') ? motivosDe('MOTIVO_BLOQUEO') : null,
    permite('ANULADA') ? motivosDe('MOTIVO_ANULACION') : null,
  ]);
  const subestadosDelEstado = subestadosDe(tarjeta.estado);
  return {
    bloquear: motivosDeBloqueo
      ? { motivos: motivosDeBloqueo, subestados: subestadosDe('BLOQUEADA') }
      : null,
    desbloquear: permite(estadoAlQueVuelve)
      ? {
          estadoAlQueVuelve: etiquetas.get(estadoAlQueVuelve)?.etiqueta ?? estadoAlQueVuelve,
          subestados: subestadosDe(estadoAlQueVuelve),
        }
      : null,
    anular: motivosDeAnulacion
      ? { motivos: motivosDeAnulacion, subestados: subestadosDe('ANULADA') }
      : null,
    // Se ofrece si el estado tiene subestados, o para quitar el que la tarjeta tiene.
    cambiarSubestado:
      subestadosDelEstado.length > 0 || tarjeta.subestadoId
        ? { subestados: subestadosDelEstado }
        : null,
  };
}

/**
 * «Asignar» en la ficha (D.1, RN-02): el enlace al asistente de asignación con la tarjeta elegida, o
 * null si no se puede asignar. El servidor lo vuelve a comprobar todo al confirmar la asignación.
 */
async function enlaceParaAsignar(
  usuario: ContextoDeUsuario,
  tarjeta: {
    id: string;
    estado: string;
    fechaVencimiento: Date | null;
    unidad: { id: string; ruta: string };
  },
  ahora: Date = new Date(),
): Promise<string | null> {
  if (tarjeta.estado !== 'DISPONIBLE') return null;
  if (tarjeta.fechaVencimiento && tarjeta.fechaVencimiento < diaEnChileComoFecha(ahora)) {
    return null;
  }
  if (!estaEnAlcance(usuario, PERMISO_PARA_ASIGNAR, tarjeta.unidad.ruta)) return null;
  const reglas: ReglaDeTransicion[] = await db.transicionConfig.findMany({
    where: { entidad: 'TARJETA', desde: 'DISPONIBLE', hacia: 'ASIGNADA' },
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
  const resultado = buscarTransicion(reglas, 'DISPONIBLE', 'ASIGNADA', 'PERSONA');
  if (!resultado.permitida) return null;
  const parametros = new URLSearchParams({ origen: tarjeta.unidad.id, tarjeta: tarjeta.id });
  return `/asignaciones/nueva?${parametros.toString()}`;
}

/** La tarjeta fue asignada si tiene un movimiento «Asignación» (supuesto de T2.4). */
async function fueAsignada(id: string): Promise<boolean> {
  const asignacion = await db.movimientoTarjeta.findFirst({
    where: { tarjetaId: id, tipo: 'ASIGNACION' },
    select: { id: true },
  });
  return asignacion !== null;
}

/**
 * «Editar» antes de la primera asignación y «Ajustar monto» después (C.5, RN-16; supuestos de
 * T2.4), cada una con su permiso sobre la unidad que custodia la tarjeta.
 */
async function accionesDelMonto(
  usuario: ContextoDeUsuario,
  tarjeta: { id: string; estado: string; montoInicial: number; ruta: string },
): Promise<Pick<AccionesDeTarjeta, 'editar' | 'ajustarMonto'>> {
  const editaria =
    ESTADOS_QUE_SE_EDITAN.includes(tarjeta.estado) &&
    estaEnAlcance(usuario, PERMISO_PARA_EDITAR, tarjeta.ruta);
  const ajustaria =
    !ESTADOS_SIN_AJUSTE_DE_MONTO.includes(tarjeta.estado) &&
    estaEnAlcance(usuario, PERMISO_PARA_AJUSTAR, tarjeta.ruta);
  if (!editaria && !ajustaria) return { editar: false, ajustarMonto: null };
  const asignada = await fueAsignada(tarjeta.id);
  return {
    editar: editaria && !asignada,
    ajustarMonto: ajustaria && asignada ? { montoActual: tarjeta.montoInicial } : null,
  };
}

/** Ficha de una tarjeta que el usuario ve, o null si no existe o está fuera de su alcance. */
export async function obtenerFichaDeTarjeta(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<FichaDeTarjeta | null> {
  if (!esIdentificador(id)) return null;
  const tarjeta = await db.tarjeta.findFirst({
    where: tarjetaVisible(usuario, id),
    select: {
      id: true,
      identificador: true,
      version: true,
      montoInicial: true,
      totalGastado: true,
      fechaVencimiento: true,
      estado: true,
      estadoPrevio: true,
      subestado: { select: { id: true, nombre: true } },
      unidadCustodia: { select: { id: true, codigo: true, nombre: true, ruta: true } },
      responsableCustodia: { select: { name: true } },
    },
  });
  if (!tarjeta) return null;
  const etiquetas = await etiquetasDeEstados(usuario, PERMISO_PARA_VER, 'TARJETA');
  const [acciones, delMonto, asignar] = await Promise.all([
    accionesPosibles(
      usuario,
      {
        estado: tarjeta.estado,
        estadoPrevio: tarjeta.estadoPrevio,
        subestadoId: tarjeta.subestado?.id ?? null,
        ruta: tarjeta.unidadCustodia.ruta,
      },
      etiquetas,
    ),
    accionesDelMonto(usuario, {
      id: tarjeta.id,
      estado: tarjeta.estado,
      montoInicial: tarjeta.montoInicial,
      ruta: tarjeta.unidadCustodia.ruta,
    }),
    enlaceParaAsignar(usuario, {
      id: tarjeta.id,
      estado: tarjeta.estado,
      fechaVencimiento: tarjeta.fechaVencimiento,
      unidad: tarjeta.unidadCustodia,
    }),
  ]);
  return {
    id: tarjeta.id,
    identificador: tarjeta.identificador,
    version: tarjeta.version,
    montoInicial: tarjeta.montoInicial,
    saldoDisponible: saldoDisponible(tarjeta),
    fechaVencimiento: tarjeta.fechaVencimiento,
    estado: {
      codigo: tarjeta.estado,
      ...(etiquetas.get(tarjeta.estado) ?? { etiqueta: tarjeta.estado, tono: 'neutro' }),
    },
    subestado: tarjeta.subestado,
    unidad: { codigo: tarjeta.unidadCustodia.codigo, nombre: tarjeta.unidadCustodia.nombre },
    aCargoDe: tarjeta.responsableCustodia?.name ?? null,
    acciones: { ...acciones, ...delMonto, asignar },
  };
}

/** Pestaña «Resumen» de la ficha: los datos de la adquisición y de la custodia (C.1, C.3 a C.6). */
export type ResumenDeTarjeta = {
  proveedor: string;
  /** Tipo y número del origen: orden de compra, convenio o proyecto. */
  origen: string;
  imputacion: string;
  cuentaContable: string;
  montoInicial: number;
  /** Los gastos vigentes de la tarjeta (G de RN-69; desde T4.4). */
  totalGastado: number;
  saldoDisponible: number;
  fechaAdquisicion: Date;
  fechaVencimiento: Date | null;
  unidad: string;
  region: string | null;
  /** Lote de la carga masiva que la registró, si no se registró una a una. */
  lote: { id: string; archivo: string; fecha: Date } | null;
  registradaEn: Date;
  /** Quién la registró, o null si la registró la plataforma. */
  registradaPor: string | null;
  /** La asignación vigente (D.1, D.2, D.4; desde T3.2), o null si la tarjeta no está asignada. */
  asignacionVigente: AsignacionVigente | null;
};

export type AsignacionVigente = {
  id: string;
  folio: string;
  fecha: Date;
  centro: string;
  responsable: string;
  finalidad: string;
  finalidadDetalle: string | null;
  /** Código interno del beneficiario, o null si no corresponde. */
  beneficiario: string | null;
  /** La entrega al responsable (D.3; desde T3.3), o null si todavía no se registra. */
  entrega: DatosDeLaEntrega | null;
  /** El usuario abre el detalle de la asignación: la ve con `asignaciones.ver`. */
  enlazar: boolean;
};

/** La asignación vigente de la tarjeta, con lo que muestra el resumen. */
async function asignacionVigenteDe(
  usuario: ContextoDeUsuario,
  tarjetaId: string,
): Promise<AsignacionVigente | null> {
  const vigente = await db.asignacionTarjeta.findFirst({
    where: { tarjetaId, activa: true },
    select: {
      beneficiario: { select: { codigo: true } },
      asignacion: {
        select: {
          id: true,
          folio: true,
          fechaAsignacion: true,
          finalidadDetalle: true,
          fechaEntrega: true,
          fechaLimiteRendicion: true,
          recepcionConfirmadaEn: true,
          centroResponsabilidad: { select: { codigo: true, nombre: true } },
          responsable: { select: { name: true } },
          finalidad: { select: { nombre: true } },
          unidadOrigen: { select: { ruta: true } },
          unidadDestino: { select: { ruta: true } },
          entregadoPor: { select: { name: true } },
          recibidoPor: { select: { name: true } },
        },
      },
    },
  });
  if (!vigente) return null;
  const { asignacion } = vigente;
  const { fechaEntrega, fechaLimiteRendicion, entregadoPor, recibidoPor } = asignacion;
  return {
    id: asignacion.id,
    folio: asignacion.folio,
    fecha: asignacion.fechaAsignacion,
    centro: `${asignacion.centroResponsabilidad.codigo} · ${asignacion.centroResponsabilidad.nombre}`,
    responsable: asignacion.responsable.name,
    finalidad: asignacion.finalidad.nombre,
    finalidadDetalle: asignacion.finalidadDetalle,
    beneficiario: vigente.beneficiario?.codigo ?? null,
    entrega:
      fechaEntrega && fechaLimiteRendicion && entregadoPor && recibidoPor
        ? {
            fecha: fechaEntrega,
            entregadoPor: entregadoPor.name,
            recibidoPor: recibidoPor.name,
            fechaLimiteRendicion,
            recepcionConfirmada: asignacion.recepcionConfirmadaEn,
          }
        : null,
    enlazar:
      tienePermiso(usuario, PERMISO_PARA_VER_ASIGNACIONES) &&
      (estaEnAlcance(usuario, PERMISO_PARA_VER_ASIGNACIONES, asignacion.unidadOrigen.ruta) ||
        estaEnAlcance(usuario, PERMISO_PARA_VER_ASIGNACIONES, asignacion.unidadDestino.ruta)),
  };
}

/** Resumen de una tarjeta que el usuario ve, o null si no existe o está fuera de su alcance. */
export async function obtenerResumenDeTarjeta(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<ResumenDeTarjeta | null> {
  if (!esIdentificador(id)) return null;
  const tarjeta = await db.tarjeta.findFirst({
    where: tarjetaVisible(usuario, id),
    select: {
      id: true,
      montoInicial: true,
      totalGastado: true,
      fechaAdquisicion: true,
      fechaVencimiento: true,
      creadoEn: true,
      creadoPor: { select: { name: true } },
      proveedor: { select: { rut: true, razonSocial: true, nombreFantasia: true } },
      origen: { select: { tipo: true, numero: true } },
      imputacion: {
        select: { codigo: true, subtitulo: true, item: true, asignacion: true, denominacion: true },
      },
      cuentaContable: { select: { codigo: true, nombre: true } },
      unidadCustodia: { select: { codigo: true, nombre: true, regionCodigo: true } },
      loteCarga: {
        select: {
          id: true,
          creadoEn: true,
          documentos: { select: { nombreOriginal: true }, orderBy: { subidoEn: 'asc' }, take: 1 },
        },
      },
    },
  });
  if (!tarjeta) return null;
  const region = REGIONES.find((valor) => valor.codigo === tarjeta.unidadCustodia.regionCodigo);
  const asignacionVigente = await asignacionVigenteDe(usuario, tarjeta.id);
  return {
    proveedor: etiquetaDeProveedor(tarjeta.proveedor),
    origen: etiquetaDeOrigen(tarjeta.origen),
    imputacion: etiquetaDeImputacion(tarjeta.imputacion),
    cuentaContable: etiquetaDeCuenta(tarjeta.cuentaContable),
    montoInicial: tarjeta.montoInicial,
    totalGastado: tarjeta.totalGastado,
    saldoDisponible: saldoDisponible(tarjeta),
    fechaAdquisicion: tarjeta.fechaAdquisicion,
    fechaVencimiento: tarjeta.fechaVencimiento,
    unidad: `${tarjeta.unidadCustodia.codigo} · ${tarjeta.unidadCustodia.nombre}`,
    region: region?.nombre ?? null,
    lote: tarjeta.loteCarga
      ? {
          id: tarjeta.loteCarga.id,
          archivo: tarjeta.loteCarga.documentos[0]?.nombreOriginal ?? 'Sin archivo',
          fecha: tarjeta.loteCarga.creadoEn,
        }
      : null,
    registradaEn: tarjeta.creadoEn,
    registradaPor: tarjeta.creadoPor?.name ?? null,
    asignacionVigente,
  };
}

/** Lo que ofrece el formulario de «Editar» y los datos actuales de la tarjeta (C.5). */
export type EdicionDeTarjetaEnPantalla = {
  tarjeta: {
    id: string;
    identificador: string;
    version: number;
    /** Valores actuales, como los escribe el formulario. */
    valores: {
      identificador: string;
      proveedorId: string;
      origenId: string;
      montoInicial: string;
      imputacionId: string;
      cuentaContableId: string;
      fechaAdquisicion: string;
      fechaVencimiento: string;
    };
    unidad: string;
  };
  /**
   * Por qué ya no se edita: el estado no lo permite o fue asignada. Null si se edita. La pantalla lo
   * explica en lugar del formulario.
   */
  impedimento: string | null;
  opciones: {
    proveedores: OpcionDeCatalogoDeAdquisicion[];
    origenes: OpcionDeCatalogoDeAdquisicion[];
    imputaciones: OpcionDeCatalogoDeAdquisicion[];
    cuentas: OpcionDeCatalogoDeAdquisicion[];
  };
};

/** Un valor desactivado se ofrece solo si la tarjeta ya lo tiene, marcado así. */
function marcarDesactivado(etiqueta: string, activo: boolean): string {
  return activo ? etiqueta : `${etiqueta} (desactivado)`;
}

/**
 * Datos para «Editar» una tarjeta (C.5): exige `tarjetas.editar` sobre la unidad que la custodia;
 * fuera del alcance, null. Ofrece los valores activos de cada catálogo y el que la tarjeta ya tiene,
 * aunque esté desactivado.
 */
export async function datosParaEditarTarjeta(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<EdicionDeTarjetaEnPantalla | null> {
  exigirPermiso(usuario, PERMISO_PARA_EDITAR);
  if (!esIdentificador(id)) return null;
  const tarjeta = await db.tarjeta.findFirst({
    where: { id, unidadCustodia: unidadesEnAlcance(usuario, PERMISO_PARA_EDITAR) },
    select: {
      id: true,
      identificador: true,
      version: true,
      estado: true,
      montoInicial: true,
      proveedorId: true,
      origenId: true,
      imputacionId: true,
      cuentaContableId: true,
      fechaAdquisicion: true,
      fechaVencimiento: true,
      unidadCustodia: { select: { codigo: true, nombre: true } },
    },
  });
  if (!tarjeta) return null;
  const [etiquetas, asignada, proveedores, origenes, imputaciones, cuentas] = await Promise.all([
    etiquetasDeEstados(usuario, PERMISO_PARA_EDITAR, 'TARJETA'),
    fueAsignada(tarjeta.id),
    opcionesDeProveedores(usuario, PERMISO_PARA_EDITAR, tarjeta.proveedorId),
    db.origenAdquisicion.findMany({
      where: { OR: [{ activo: true }, { id: tarjeta.origenId }] },
      orderBy: [{ tipo: 'asc' }, { numero: 'asc' }],
      select: { id: true, tipo: true, numero: true, activo: true },
    }),
    db.imputacionPresupuestaria.findMany({
      where: { OR: [{ activa: true }, { id: tarjeta.imputacionId }] },
      orderBy: { codigo: 'asc' },
      select: {
        id: true,
        codigo: true,
        subtitulo: true,
        item: true,
        asignacion: true,
        denominacion: true,
        activa: true,
      },
    }),
    db.cuentaContable.findMany({
      where: { OR: [{ activa: true }, { id: tarjeta.cuentaContableId }] },
      orderBy: { codigo: 'asc' },
      select: { id: true, codigo: true, nombre: true, activa: true },
    }),
  ]);
  const estado = etiquetas.get(tarjeta.estado)?.etiqueta ?? tarjeta.estado;
  const impedimento = impedimentoParaEditar({
    estado: tarjeta.estado,
    etiquetaDelEstado: estado,
    fueAsignada: asignada,
  });
  return {
    tarjeta: {
      id: tarjeta.id,
      identificador: tarjeta.identificador,
      version: tarjeta.version,
      valores: {
        identificador: tarjeta.identificador,
        proveedorId: tarjeta.proveedorId,
        origenId: tarjeta.origenId,
        montoInicial: String(tarjeta.montoInicial),
        imputacionId: tarjeta.imputacionId,
        cuentaContableId: tarjeta.cuentaContableId,
        fechaAdquisicion: aTextoDeDia(tarjeta.fechaAdquisicion),
        fechaVencimiento: tarjeta.fechaVencimiento ? aTextoDeDia(tarjeta.fechaVencimiento) : '',
      },
      unidad: `${tarjeta.unidadCustodia.codigo} · ${tarjeta.unidadCustodia.nombre}`,
    },
    impedimento,
    opciones: {
      proveedores,
      origenes: origenes.map((origen) => ({
        valor: origen.id,
        etiqueta: marcarDesactivado(etiquetaDeOrigen(origen), origen.activo),
      })),
      imputaciones: imputaciones.map((imputacion) => ({
        valor: imputacion.id,
        etiqueta: marcarDesactivado(etiquetaDeImputacion(imputacion), imputacion.activa),
      })),
      cuentas: cuentas.map((cuenta) => ({
        valor: cuenta.id,
        etiqueta: marcarDesactivado(etiquetaDeCuenta(cuenta), cuenta.activa),
      })),
    },
  };
}

/** Historial de movimientos: en orden cronológico, del más antiguo al más reciente (C.9). */
export const LISTADO_DE_MOVIMIENTOS = {
  ordenes: ['fecha'],
  ordenPorDefecto: 'fecha',
  direccionPorDefecto: 'asc',
} as const satisfies ConfiguracionDeListado<string, never>;

export type ParametrosDeMovimientos = ParametrosDeListado<'fecha', never>;

export type FilaDeMovimiento = {
  id: string;
  fecha: Date;
  tipo: string;
  estadoAnterior: { etiqueta: string; tono: TonoDeEstado } | null;
  estadoNuevo: { etiqueta: string; tono: TonoDeEstado } | null;
  subestado: string | null;
  unidadOrigen: string | null;
  unidadDestino: string | null;
  monto: number | null;
  /** En un ajuste de monto, el monto asignado antes del ajuste. */
  montoAnterior: number | null;
  motivo: string | null;
  detalle: string | null;
  /** Nombre de quien lo hizo, o null si lo hizo la plataforma. */
  usuario: string | null;
};

/**
 * Movimientos de una tarjeta que el usuario ve (C.9): estado, custodia y montos, con usuario, fecha y
 * motivo. Null si la tarjeta no existe o está fuera de su alcance.
 */
export async function listarMovimientosDeTarjeta(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDeMovimientos,
): Promise<{ filas: FilaDeMovimiento[]; total: number } | null> {
  const tarjeta = await buscarTarjetaVisible(usuario, id);
  if (!tarjeta) return null;

  const where = { tarjetaId: tarjeta.id };
  const unidad = { select: { codigo: true, nombre: true } } as const;
  const [total, movimientos, etiquetas] = await Promise.all([
    db.movimientoTarjeta.count({ where }),
    db.movimientoTarjeta.findMany({
      where,
      orderBy: [{ fecha: parametros.direccion }, { id: parametros.direccion }],
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: {
        id: true,
        fecha: true,
        tipo: true,
        estadoAnterior: true,
        estadoNuevo: true,
        monto: true,
        montoAnterior: true,
        detalle: true,
        subestado: { select: { nombre: true } },
        motivo: { select: { nombre: true } },
        unidadOrigen: unidad,
        unidadDestino: unidad,
        usuario: { select: { name: true } },
      },
    }),
    etiquetasDeEstados(usuario, PERMISO_PARA_VER, 'TARJETA'),
  ]);
  const estado = (codigo: string | null) =>
    codigo ? (etiquetas.get(codigo) ?? { etiqueta: codigo, tono: 'neutro' as const }) : null;
  const nombreDeUnidad = (valor: { codigo: string; nombre: string } | null) =>
    valor ? `${valor.codigo} · ${valor.nombre}` : null;
  return {
    total,
    filas: movimientos.map((movimiento) => ({
      id: movimiento.id,
      fecha: movimiento.fecha,
      tipo: TIPOS_DE_MOVIMIENTO[movimiento.tipo] ?? movimiento.tipo,
      estadoAnterior: estado(movimiento.estadoAnterior),
      estadoNuevo: estado(movimiento.estadoNuevo),
      subestado: movimiento.subestado?.nombre ?? null,
      unidadOrigen: nombreDeUnidad(movimiento.unidadOrigen),
      unidadDestino: nombreDeUnidad(movimiento.unidadDestino),
      monto: movimiento.monto,
      montoAnterior: movimiento.montoAnterior,
      motivo: movimiento.motivo?.nombre ?? null,
      detalle: movimiento.detalle,
      usuario: movimiento.usuario?.name ?? null,
    })),
  };
}

/**
 * Etapa del ciclo de vida a la que pertenece cada movimiento (A.2): de la adquisición a la
 * rendición, la revisión, los movimientos de saldo y el cierre definitivo.
 */
const ETAPAS: Record<TipoMovimientoTarjeta, string> = {
  REGISTRO: 'Adquisición',
  CAMBIO_ESTADO: 'Estado',
  CAMBIO_SUBESTADO: 'Estado',
  VENCIMIENTO: 'Estado',
  TRASPASO_CUSTODIA: 'Custodia',
  ASIGNACION: 'Asignación',
  ANULACION_ASIGNACION: 'Asignación',
  ENTREGA: 'Entrega',
  RECEPCION: 'Entrega',
  GASTO: 'Gastos',
  RENDICION_ENVIADA: 'Rendición',
  RENDICION_RESUELTA: 'Revisión',
  REINTEGRO: 'Movimientos de saldo',
  DEVOLUCION: 'Movimientos de saldo',
  AJUSTE_MONTO: 'Movimientos de saldo',
  REEMISION: 'Reemisión',
  CIERRE: 'Cierre',
};

/** Un paso de la línea de tiempo de la tarjeta, con su usuario, su fecha y su hora (A.2). */
export type PasoDeTrazabilidad = {
  id: string;
  fecha: Date;
  /** Etapa del ciclo de vida: «Adquisición», «Asignación», «Movimientos de saldo»… */
  etapa: string;
  /** El movimiento: «Registro», «Cambio de estado», «Ajuste de monto»… */
  titulo: string;
  /** Lo que pasó, en frases cortas. */
  descripcion: string[];
  /** Motivo del catálogo, motivo escrito o detalle, si lo hay. */
  motivo: string | null;
  /** Estado con que quedó la tarjeta. */
  estado: EtiquetaDeEstado | null;
  /** Nombre de quien lo hizo, o null si lo hizo la plataforma: se muestra como «Sistema». */
  usuario: string | null;
};

const UNIDAD_DEL_PASO = { select: { codigo: true, nombre: true } } as const;

const COLUMNAS_DEL_PASO = {
  id: true,
  fecha: true,
  tipo: true,
  estadoAnterior: true,
  estadoNuevo: true,
  monto: true,
  montoAnterior: true,
  detalle: true,
  subestado: { select: { nombre: true } },
  motivo: { select: { nombre: true } },
  unidadOrigen: UNIDAD_DEL_PASO,
  unidadDestino: UNIDAD_DEL_PASO,
  responsableOrigen: { select: { name: true } },
  responsableDestino: { select: { name: true } },
  referenciaTipo: true,
  referenciaId: true,
  usuario: { select: { name: true } },
} satisfies Prisma.MovimientoTarjetaSelect;

type MovimientoDelPaso = Prisma.MovimientoTarjetaGetPayload<{ select: typeof COLUMNAS_DEL_PASO }>;

/** Lo que dice el paso del registro: la adquisición, el monto y la custodia inicial. */
type DatosDeLaAdquisicion = {
  fechaAdquisicion: Date;
  proveedor: string;
  origen: string;
  /** Archivo de la carga masiva que la registró, o null si se registró una a una. */
  archivoDelLote: string | null;
};

function nombreDeUnidad(unidad: { codigo: string; nombre: string } | null): string | null {
  return unidad ? `${unidad.codigo} · ${unidad.nombre}` : null;
}

/**
 * Las frases de un traspaso de custodia (D.6): de qué unidad a cuál, quién entregó y quién recibió,
 * el folio de su comprobante y la observación, si la hay.
 */
function describirTraspaso(movimiento: MovimientoDelPaso, folio: string | null): string[] {
  const frases: string[] = [];
  const origen = nombreDeUnidad(movimiento.unidadOrigen);
  const destino = nombreDeUnidad(movimiento.unidadDestino);
  if (origen && destino) frases.push(`La custodia pasó de ${origen} a ${destino}.`);
  if (movimiento.responsableOrigen && movimiento.responsableDestino) {
    frases.push(
      `Entregó ${movimiento.responsableOrigen.name} y recibió ${movimiento.responsableDestino.name}.`,
    );
  }
  if (folio) frases.push(`Comprobante de traspaso ${folio}.`);
  if (movimiento.detalle) frases.push(`Observación: ${movimiento.detalle}`);
  return frases;
}

/** El día de la entrega y la fecha límite de rendición de una asignación entregada. */
type FechasDeLaEntrega = { fechaEntrega: Date; fechaLimiteRendicion: Date };

/**
 * Las frases de la entrega y de la recepción (D.3; RN-30, RN-31): quién entregó y quién recibió, el
 * día de la entrega, la asignación y el plazo de rendición.
 */
function describirEntrega(
  movimiento: MovimientoDelPaso,
  folio: string | null,
  fechas: FechasDeLaEntrega | null,
): string[] {
  const frases: string[] = [];
  const recibe = movimiento.responsableDestino?.name;
  if (movimiento.tipo === 'RECEPCION') {
    if (recibe) frases.push(`${recibe} confirmó que recibió la tarjeta.`);
    if (folio) frases.push(`Asignación ${folio}.`);
    return frases;
  }
  if (movimiento.responsableOrigen && recibe) {
    frases.push(
      `Entregó ${movimiento.responsableOrigen.name} y recibió ${recibe}, que queda a cargo de la tarjeta.`,
    );
  }
  if (fechas) {
    frases.push(`Fecha de entrega: ${formatearFechaCalendario(fechas.fechaEntrega)}.`);
  }
  if (folio) frases.push(`Asignación ${folio}.`);
  if (fechas) {
    frases.push(
      `Plazo de rendición: hasta el ${formatearFechaCalendario(fechas.fechaLimiteRendicion)}.`,
    );
  }
  return frases;
}

/** Los folios y las fechas de entrega de los traspasos y las asignaciones de la página. */
type ReferenciasDelPaso = {
  folioDe: (id: string | null) => string | null;
  entregaDe: (id: string | null) => FechasDeLaEntrega | null;
};

/** Las frases de un paso: estado, subestado, custodia, responsable y monto, según el movimiento. */
function describirPaso(
  movimiento: MovimientoDelPaso,
  adquisicion: DatosDeLaAdquisicion,
  etiquetaDe: (codigo: string) => string,
  { folioDe, entregaDe }: ReferenciasDelPaso,
): string[] {
  if (movimiento.tipo === 'TRASPASO_CUSTODIA') {
    return describirTraspaso(movimiento, folioDe(movimiento.referenciaId));
  }
  if (movimiento.tipo === 'ENTREGA' || movimiento.tipo === 'RECEPCION') {
    const asignacion = movimiento.referenciaTipo === 'Asignacion' ? movimiento.referenciaId : null;
    return describirEntrega(movimiento, folioDe(asignacion), entregaDe(asignacion));
  }
  const frases: string[] = [];
  const origen = nombreDeUnidad(movimiento.unidadOrigen);
  const destino = nombreDeUnidad(movimiento.unidadDestino);
  if (movimiento.tipo === 'REGISTRO') {
    frases.push(
      `Adquirida el ${formatearFechaCalendario(adquisicion.fechaAdquisicion)} a ${adquisicion.proveedor}, con ${adquisicion.origen}.`,
    );
    frases.push(
      adquisicion.archivoDelLote
        ? `Registrada por carga masiva, con el archivo «${adquisicion.archivoDelLote}».`
        : 'Registrada en el registro individual.',
    );
    if (movimiento.monto !== null) {
      frases.push(`Monto asignado: ${formatearMonto(movimiento.monto)}.`);
    }
    if (destino) frases.push(`Queda en custodia de ${destino}.`);
    return frases;
  }
  const { estadoAnterior, estadoNuevo } = movimiento;
  if (estadoAnterior && estadoNuevo && estadoAnterior !== estadoNuevo) {
    frases.push(`Pasó de «${etiquetaDe(estadoAnterior)}» a «${etiquetaDe(estadoNuevo)}».`);
  }
  if (movimiento.tipo === 'CAMBIO_SUBESTADO') {
    frases.push(
      movimiento.subestado
        ? `Quedó con el subestado «${movimiento.subestado.nombre}».`
        : 'Quedó sin subestado.',
    );
  }
  if (origen && destino && origen !== destino) {
    frases.push(`La custodia pasó de ${origen} a ${destino}.`);
  } else if (destino) {
    frases.push(`Custodia: ${destino}.`);
  }
  if (movimiento.responsableDestino) {
    frases.push(`Responsable: ${movimiento.responsableDestino.name}.`);
  }
  // La asignación y su anulación nombran el folio de la asignación (D.1, RN-08).
  const folio =
    movimiento.referenciaTipo === 'Asignacion' ? folioDe(movimiento.referenciaId) : null;
  if (folio && movimiento.tipo === 'ASIGNACION') frases.push(`Asignación ${folio}.`);
  if (folio && movimiento.tipo === 'ANULACION_ASIGNACION') {
    frases.push(`Se anuló la asignación ${folio}.`);
    if (movimiento.responsableOrigen) {
      frases.push(`Deja de ser responsable ${movimiento.responsableOrigen.name}.`);
    }
  }
  // Una tarjeta anulada en manos de una persona deja de estar a su cargo (D.6, T3.5).
  if (movimiento.tipo === 'CAMBIO_ESTADO' && movimiento.responsableOrigen) {
    frases.push(`Deja de estar a cargo de ${movimiento.responsableOrigen.name}.`);
  }
  if (movimiento.tipo === 'AJUSTE_MONTO' && movimiento.montoAnterior !== null) {
    frases.push(
      `El monto asignado pasó de ${formatearMonto(movimiento.montoAnterior)} a ${formatearMonto(movimiento.monto ?? 0)}.`,
    );
  } else if (movimiento.monto !== null) {
    frases.push(`Monto: ${formatearMonto(movimiento.monto)}.`);
  }
  return frases;
}

/**
 * Trazabilidad de una tarjeta que el usuario ve (A.2): sus movimientos como una línea de tiempo, del
 * más antiguo al más reciente, cada paso con su etapa, usuario, fecha y hora. Desde las fases
 * siguientes suma la custodia, la asignación, la entrega, los gastos, la rendición, la revisión, los
 * reintegros y el cierre, que dejan su movimiento. Null si la tarjeta no existe o está fuera de su
 * alcance.
 */
export async function lineaDeTrazabilidad(
  usuario: ContextoDeUsuario,
  id: string,
  parametros: ParametrosDeMovimientos,
): Promise<{ pasos: PasoDeTrazabilidad[]; total: number } | null> {
  if (!esIdentificador(id)) return null;
  const tarjeta = await db.tarjeta.findFirst({
    where: tarjetaVisible(usuario, id),
    select: {
      id: true,
      fechaAdquisicion: true,
      proveedor: { select: { rut: true, razonSocial: true, nombreFantasia: true } },
      origen: { select: { tipo: true, numero: true } },
      loteCarga: {
        select: {
          documentos: { select: { nombreOriginal: true }, orderBy: { subidoEn: 'asc' }, take: 1 },
        },
      },
    },
  });
  if (!tarjeta) return null;

  const where = { tarjetaId: tarjeta.id };
  const [total, movimientos, etiquetas] = await Promise.all([
    db.movimientoTarjeta.count({ where }),
    db.movimientoTarjeta.findMany({
      where,
      orderBy: [{ fecha: parametros.direccion }, { id: parametros.direccion }],
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: COLUMNAS_DEL_PASO,
    }),
    etiquetasDeEstados(usuario, PERMISO_PARA_VER, 'TARJETA'),
  ]);
  const adquisicion: DatosDeLaAdquisicion = {
    fechaAdquisicion: tarjeta.fechaAdquisicion,
    proveedor: etiquetaDeProveedor(tarjeta.proveedor),
    origen: etiquetaDeOrigen(tarjeta.origen),
    archivoDelLote: tarjeta.loteCarga
      ? (tarjeta.loteCarga.documentos[0]?.nombreOriginal ?? 'Sin archivo')
      : null,
  };
  const etiquetaDe = (codigo: string) => etiquetas.get(codigo)?.etiqueta ?? codigo;
  // El folio de cada traspaso (D.6) y de cada asignación (D.1) de la página.
  const idsDe = (tipo: string) =>
    movimientos.flatMap((movimiento) =>
      movimiento.referenciaTipo === tipo && movimiento.referenciaId
        ? [movimiento.referenciaId]
        : [],
    );
  const [idsDeTraspasos, idsDeAsignaciones] = [idsDe('Traspaso'), idsDe('Asignacion')];
  const [traspasos, asignaciones] = await Promise.all([
    idsDeTraspasos.length === 0
      ? []
      : db.traspaso.findMany({
          where: { id: { in: idsDeTraspasos } },
          select: { id: true, folio: true },
        }),
    idsDeAsignaciones.length === 0
      ? []
      : db.asignacion.findMany({
          where: { id: { in: idsDeAsignaciones } },
          select: { id: true, folio: true, fechaEntrega: true, fechaLimiteRendicion: true },
        }),
  ]);
  // Los identificadores son UUID: no se repiten entre traspasos y asignaciones.
  const folios = new Map([...traspasos, ...asignaciones].map(({ id, folio }) => [id, folio]));
  const entregas = new Map(
    asignaciones.flatMap(({ id, fechaEntrega, fechaLimiteRendicion }) =>
      fechaEntrega && fechaLimiteRendicion ? [[id, { fechaEntrega, fechaLimiteRendicion }]] : [],
    ),
  );
  const referencias: ReferenciasDelPaso = {
    folioDe: (id) => (id ? (folios.get(id) ?? null) : null),
    entregaDe: (id) => (id ? (entregas.get(id) ?? null) : null),
  };
  return {
    total,
    pasos: movimientos.map((movimiento) => {
      // En un traspaso, la observación va en la descripción: no es un motivo.
      const motivo =
        movimiento.tipo === 'TRASPASO_CUSTODIA'
          ? ''
          : [movimiento.motivo?.nombre, movimiento.detalle].filter(Boolean).join(': ');
      return {
        id: movimiento.id,
        fecha: movimiento.fecha,
        etapa: ETAPAS[movimiento.tipo],
        titulo: TIPOS_DE_MOVIMIENTO[movimiento.tipo] ?? movimiento.tipo,
        descripcion: describirPaso(movimiento, adquisicion, etiquetaDe, referencias),
        motivo: motivo === '' ? null : motivo,
        estado: movimiento.estadoNuevo
          ? (etiquetas.get(movimiento.estadoNuevo) ?? {
              etiqueta: movimiento.estadoNuevo,
              tono: 'neutro',
            })
          : null,
        usuario: movimiento.usuario?.name ?? null,
      };
    }),
  };
}

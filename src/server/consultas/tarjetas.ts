import { z } from 'zod';

import type { Prisma } from '@/generated/prisma/client';
import {
  buscarTransicion,
  CODIGO_DEL_MOTIVO_OTRO,
  TIPOS_DE_MOVIMIENTO,
  type ReglaDeTransicion,
} from '@/lib/estados-de-tarjeta';
import type { TonoDeEstado } from '@/lib/estados';
import type { ConfiguracionDeListado, ParametrosDeListado } from '@/lib/listados';
import { db } from '@/server/db';
import type { ClaveDeCatalogo } from '@/server/configuracion/catalogos';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { estaEnAlcance, exigirPermiso, unidadesEnAlcance } from '@/server/permisos/verificar';

import { etiquetasDeEstados, type EtiquetaDeEstado } from './estados';

/**
 * Lecturas de la ficha de una tarjeta (C.8, C.9): su encabezado, las acciones que el usuario puede
 * hacer en su estado y su historial de movimientos. Ver la ficha exige `tarjetas.ver` sobre la unidad
 * que custodia la tarjeta (docs/03-roles-y-permisos.md, «Reglas de alcance»); fuera del alcance, la
 * tarjeta no existe para el usuario. T2.4 completa la ficha y agrega el listado.
 */

const PERMISO_PARA_VER = 'tarjetas.ver';
const PERMISO_PARA_CAMBIAR = 'tarjetas.cambiar_estado';

/** El identificador llega desde la URL: si no es un UUID, la tarjeta no existe. */
function esIdentificador(id: string): boolean {
  return z.uuid().safeParse(id).success;
}

/** La tarjeta, si existe y el usuario la ve: la custodia una unidad de su alcance. */
function tarjetaVisible(usuario: ContextoDeUsuario, id: string): Prisma.TarjetaWhereInput {
  return { id, unidadCustodia: unidadesEnAlcance(usuario, PERMISO_PARA_VER) };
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

/** Lo que necesita cada diálogo de la ficha. Null si la acción no se ofrece. */
export type AccionesDeTarjeta = {
  bloquear: { motivos: OpcionDeMotivo[]; subestados: OpcionDeSubestado[] } | null;
  desbloquear: { estadoAlQueVuelve: string; subestados: OpcionDeSubestado[] } | null;
  anular: { motivos: OpcionDeMotivo[]; subestados: OpcionDeSubestado[] } | null;
  cambiarSubestado: { subestados: OpcionDeSubestado[] } | null;
};

export type FichaDeTarjeta = {
  id: string;
  identificador: string;
  version: number;
  montoInicial: number;
  fechaVencimiento: Date | null;
  estado: { codigo: string } & EtiquetaDeEstado;
  subestado: { id: string; nombre: string } | null;
  unidad: { codigo: string; nombre: string };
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
): Promise<AccionesDeTarjeta> {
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
      fechaVencimiento: true,
      estado: true,
      estadoPrevio: true,
      subestado: { select: { id: true, nombre: true } },
      unidadCustodia: { select: { codigo: true, nombre: true, ruta: true } },
    },
  });
  if (!tarjeta) return null;
  const etiquetas = await etiquetasDeEstados(usuario, PERMISO_PARA_VER, 'TARJETA');
  const acciones = await accionesPosibles(
    usuario,
    {
      estado: tarjeta.estado,
      estadoPrevio: tarjeta.estadoPrevio,
      subestadoId: tarjeta.subestado?.id ?? null,
      ruta: tarjeta.unidadCustodia.ruta,
    },
    etiquetas,
  );
  return {
    id: tarjeta.id,
    identificador: tarjeta.identificador,
    version: tarjeta.version,
    montoInicial: tarjeta.montoInicial,
    fechaVencimiento: tarjeta.fechaVencimiento,
    estado: {
      codigo: tarjeta.estado,
      ...(etiquetas.get(tarjeta.estado) ?? { etiqueta: tarjeta.estado, tono: 'neutro' }),
    },
    subestado: tarjeta.subestado,
    unidad: { codigo: tarjeta.unidadCustodia.codigo, nombre: tarjeta.unidadCustodia.nombre },
    acciones,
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
      motivo: movimiento.motivo?.nombre ?? null,
      detalle: movimiento.detalle,
      usuario: movimiento.usuario?.name ?? null,
    })),
  };
}

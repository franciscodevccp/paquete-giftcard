import { z } from 'zod';

import {
  ENTIDADES_CON_ESTADO,
  NOMBRES_DE_ENTIDAD,
  TONOS_DE_ESTADO,
  type EntidadConEstado,
  type TonoDeEstado,
} from '@/lib/estados';
import {
  ESTADOS_DE_TARJETA,
  ESTADOS_INICIALES,
  TRANSICIONES_DE_TARJETA,
  type EstadoInicial,
} from '@/server/configuracion/estados';
import { db } from '@/server/db';
import { esClaveDePermiso, PERMISOS, type ClaveDePermiso } from '@/server/permisos/catalogo';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { exigirPermiso, tieneAlcanceNacional } from '@/server/permisos/verificar';

/**
 * Lecturas de los estados y de las transiciones de la tarjeta (L.4, C.8; docs/04-modelo-de-datos.md,
 * sección 10). La pantalla de administración exige `admin.catalogos` con alcance nacional.
 * `etiquetasDeEstados` y `estadosDeTarjetaParaElegir` las usan las pantallas que muestran estados:
 * reciben el usuario y el permiso de esa pantalla, y lo comprueban (docs/03-roles-y-permisos.md).
 */

const PERMISO = 'admin.catalogos';

function esIdentificador(id: string): boolean {
  return z.uuid().safeParse(id).success;
}

function puedeAdministrar(usuario: ContextoDeUsuario): boolean {
  return tieneAlcanceNacional(usuario, PERMISO);
}

function esTono(color: string): color is TonoDeEstado {
  return (TONOS_DE_ESTADO as readonly string[]).includes(color);
}

function esEntidad(entidad: string): entidad is EntidadConEstado {
  return (ENTIDADES_CON_ESTADO as readonly string[]).includes(entidad);
}

export type EtiquetaDeEstado = { etiqueta: string; tono: TonoDeEstado };

/**
 * Etiqueta y color vigentes de cada estado de una entidad, para la pantalla que los muestra con su
 * permiso. Un estado que la base todavía no tiene usa sus valores iniciales.
 */
export async function etiquetasDeEstados(
  usuario: ContextoDeUsuario,
  permiso: ClaveDePermiso,
  entidad: EntidadConEstado,
): Promise<Map<string, EtiquetaDeEstado>> {
  exigirPermiso(usuario, permiso);
  const guardados = await db.estadoConfig.findMany({
    where: { entidad },
    select: { codigo: true, etiqueta: true, color: true },
  });
  const etiquetas = new Map<string, EtiquetaDeEstado>();
  const iniciales: readonly EstadoInicial[] = ESTADOS_INICIALES[entidad];
  for (const { codigo, etiqueta, color } of iniciales)
    etiquetas.set(codigo, { etiqueta, tono: color });
  for (const { codigo, etiqueta, color } of guardados) {
    etiquetas.set(codigo, { etiqueta, tono: esTono(color) ? color : 'neutro' });
  }
  return etiquetas;
}

/** Estados de la tarjeta para elegir el de un subestado: su código y su etiqueta vigente. */
export async function estadosDeTarjetaParaElegir(
  usuario: ContextoDeUsuario,
  permiso: ClaveDePermiso,
): Promise<{ valor: string; etiqueta: string }[]> {
  const etiquetas = await etiquetasDeEstados(usuario, permiso, 'TARJETA');
  return ESTADOS_DE_TARJETA.map((codigo) => ({
    valor: codigo,
    etiqueta: etiquetas.get(codigo)?.etiqueta ?? codigo,
  }));
}

export type FilaDeEstado = {
  id: string;
  codigo: string;
  etiqueta: string;
  tono: TonoDeEstado;
  descripcion: string;
};

export type EstadosDeEntidad = {
  entidad: EntidadConEstado;
  nombre: string;
  estados: FilaDeEstado[];
};

/** Orden de un estado en la definición del código. */
function posicionDelEstado(entidad: EntidadConEstado, codigo: string): number {
  const posicion = ESTADOS_INICIALES[entidad].findIndex((estado) => estado.codigo === codigo);
  return posicion === -1 ? Number.MAX_SAFE_INTEGER : posicion;
}

/** Los estados de cada entidad, en el orden del código. Es una lista cerrada. */
export async function listarEstados(usuario: ContextoDeUsuario): Promise<EstadosDeEntidad[]> {
  if (!puedeAdministrar(usuario)) return [];
  const estados = await db.estadoConfig.findMany({
    select: {
      id: true,
      entidad: true,
      codigo: true,
      etiqueta: true,
      color: true,
      descripcion: true,
    },
  });
  return ENTIDADES_CON_ESTADO.map((entidad) => ({
    entidad,
    nombre: NOMBRES_DE_ENTIDAD[entidad],
    estados: estados
      .filter((estado) => estado.entidad === entidad)
      .sort((a, b) => posicionDelEstado(entidad, a.codigo) - posicionDelEstado(entidad, b.codigo))
      .map(({ id, codigo, etiqueta, color, descripcion }) => ({
        id,
        codigo,
        etiqueta,
        tono: esTono(color) ? color : 'neutro',
        descripcion,
      })),
  }));
}

export type DetalleDeEstado = FilaDeEstado & {
  entidad: EntidadConEstado;
  nombreDeEntidad: string;
  version: number;
  /** Etiqueta con que nace el estado, para reconocerlo aunque se haya renombrado. */
  etiquetaInicial: string;
  actualizadoEn: Date | null;
  actualizadoPor: string | null;
};

/** Un estado, o null si no existe o el usuario no administra los estados. */
export async function obtenerEstado(
  usuario: ContextoDeUsuario,
  id: string,
): Promise<DetalleDeEstado | null> {
  if (!puedeAdministrar(usuario) || !esIdentificador(id)) return null;
  const estado = await db.estadoConfig.findUnique({
    where: { id },
    select: {
      id: true,
      entidad: true,
      codigo: true,
      etiqueta: true,
      color: true,
      descripcion: true,
      version: true,
      actualizadoEn: true,
      actualizadoPor: { select: { name: true } },
    },
  });
  if (!estado || !esEntidad(estado.entidad)) return null;
  const inicial = ESTADOS_INICIALES[estado.entidad].find(({ codigo }) => codigo === estado.codigo);
  return {
    id: estado.id,
    codigo: estado.codigo,
    etiqueta: estado.etiqueta,
    tono: esTono(estado.color) ? estado.color : 'neutro',
    descripcion: estado.descripcion,
    entidad: estado.entidad,
    nombreDeEntidad: NOMBRES_DE_ENTIDAD[estado.entidad],
    version: estado.version,
    etiquetaInicial: inicial?.etiqueta ?? estado.codigo,
    actualizadoEn: estado.actualizadoEn,
    actualizadoPor: estado.actualizadoPor?.name ?? null,
  };
}

export type SubestadosDeTarjeta = {
  /** Catálogo de los subestados, para administrarlos. */
  catalogoId: string | null;
  /** Subestados activos de cada estado, por su código. */
  porEstado: Map<string, string[]>;
};

/** Subestados activos de la tarjeta, agrupados por estado. */
export async function subestadosDeTarjeta(
  usuario: ContextoDeUsuario,
): Promise<SubestadosDeTarjeta> {
  const porEstado = new Map<string, string[]>();
  if (!puedeAdministrar(usuario)) return { catalogoId: null, porEstado };
  const catalogo = await db.catalogo.findUnique({
    where: { clave: 'SUBESTADO_TARJETA' },
    select: {
      id: true,
      items: {
        where: { activo: true },
        orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
        select: { nombre: true, datos: true },
      },
    },
  });
  for (const { nombre, datos } of catalogo?.items ?? []) {
    const estado =
      datos !== null && typeof datos === 'object' && !Array.isArray(datos) ? datos.estado : null;
    if (typeof estado !== 'string') continue;
    porEstado.set(estado, [...(porEstado.get(estado) ?? []), nombre]);
  }
  return { catalogoId: catalogo?.id ?? null, porEstado };
}

export type FilaDeTransicion = {
  id: string;
  regla: string;
  desde: string;
  hacia: string;
  accion: string;
  /** Lo que permite el permiso que exige, o null en las automáticas. */
  permiso: string | null;
  automatica: boolean;
  motivoObligatorio: boolean;
  requiereMotivo: boolean;
  activa: boolean;
  version: number;
};

/** Orden de una transición en la definición del código (docs/05, sección 1.2). */
function posicionDeLaTransicion(desde: string, hacia: string): number {
  const posicion = TRANSICIONES_DE_TARJETA.findIndex(
    (transicion) => transicion.desde === desde && transicion.hacia === hacia,
  );
  return posicion === -1 ? Number.MAX_SAFE_INTEGER : posicion;
}

/** Las transiciones de la tarjeta, en el orden de docs/05, con las etiquetas vigentes de los estados. */
export async function listarTransiciones(usuario: ContextoDeUsuario): Promise<FilaDeTransicion[]> {
  if (!puedeAdministrar(usuario)) return [];
  const [transiciones, etiquetas] = await Promise.all([
    db.transicionConfig.findMany({ where: { entidad: 'TARJETA' } }),
    etiquetasDeEstados(usuario, PERMISO, 'TARJETA'),
  ]);
  return transiciones
    .sort(
      (a, b) => posicionDeLaTransicion(a.desde, a.hacia) - posicionDeLaTransicion(b.desde, b.hacia),
    )
    .map((transicion) => ({
      id: transicion.id,
      regla: transicion.regla,
      desde: etiquetas.get(transicion.desde)?.etiqueta ?? transicion.desde,
      hacia: etiquetas.get(transicion.hacia)?.etiqueta ?? transicion.hacia,
      accion: transicion.accion,
      permiso:
        transicion.permisoClave && esClaveDePermiso(transicion.permisoClave)
          ? PERMISOS[transicion.permisoClave]
          : transicion.permisoClave,
      automatica: transicion.automatica,
      motivoObligatorio: transicion.motivoObligatorio,
      requiereMotivo: transicion.requiereMotivo,
      activa: transicion.activa,
      version: transicion.version,
    }));
}

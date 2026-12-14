import type { EstadoRendicion, Prisma } from '@/generated/prisma/client';
import { diaEnChileComoFecha } from '@/lib/fechas';
import type { EstadoDeCelda } from '@/lib/reportes';
import { saldoDisponible } from '@/lib/saldos';
import { etiquetasDeEstados } from '@/server/consultas/estados';
import { PERMISO_DE_REPORTES } from '@/server/consultas/reportes';
import { db } from '@/server/db';
import { exigirPermiso } from '@/server/permisos/verificar';

import { definirReporte, type DireccionDeOrden } from './definicion';
import { opcionesDeEstados } from './opciones';

/**
 * Reporte de tarjetas pendientes de rendición (H.5; docs/05-reglas-de-negocio.md, sección 10): una
 * fila por tarjeta entregada que todavía no tiene su rendición final resuelta, con su plazo, sus días
 * de atraso y la rendición en curso. Son las tarjetas a cargo de una persona (T3.3) que siguen
 * Asignadas, Bloqueadas o Vencidas, como las que vigilan las alertas de plazos (T7.1): la rendición
 * final aceptada o rechazada deja la tarjeta Rendida (RN-67), y la anulación de la asignación le
 * quita la entrega. El período se aplica a la fecha de entrega, y la unidad es la que custodia la
 * tarjeta, la del responsable.
 */

/** Estados de una tarjeta entregada cuya rendición sigue pendiente: también se rinde la que se bloqueó o venció. */
const ESTADOS_CON_RENDICION_PENDIENTE = ['ASIGNADA', 'BLOQUEADA', 'VENCIDA'] as const;

/** La rendición final resuelta cierra lo pendiente (RN-67). */
const ESTADOS_RESUELTOS: EstadoRendicion[] = ['ACEPTADA', 'RECHAZADA'];

/** Estados de la rendición en curso: una tarjeta tiene a lo más una (RN-47). */
const ESTADOS_EN_CURSO = ['BORRADOR', 'EN_REVISION', 'OBSERVADA'] as const;

/** Valor del filtro «Rendición en curso» para las tarjetas que no tienen una. */
const NINGUNA = 'NINGUNA';

const ATRASOS = ['CON_ATRASO', 'SIN_ATRASO'] as const;

const UN_DIA = 24 * 60 * 60 * 1000;

type FilaDePendiente = {
  tarjetaId: string;
  identificador: string;
  unidad: string;
  responsable: string;
  fechaEntrega: Date | null;
  fechaLimite: Date | null;
  atraso: number | null;
  rendicion: EstadoDeCelda;
  monto: number;
  saldo: number;
};

type Filtro = 'atraso' | 'rendicion';

/**
 * Días corridos desde la fecha límite de rendición hasta hoy, en días de Chile: cero mientras no
 * vence. El plazo se cuenta en días corridos (S-04), y el día límite todavía está a tiempo.
 */
export function diasDeAtraso(fechaLimite: Date, hoy: Date): number {
  return Math.max(0, Math.round((hoy.getTime() - fechaLimite.getTime()) / UN_DIA));
}

/**
 * El orden de cada columna ordenable. Los días de atraso crecen cuando la fecha límite es más
 * antigua: se ordenan por ella, al revés. El identificador desempata.
 */
const ORDENES: Record<
  string,
  (direccion: DireccionDeOrden) => Prisma.TarjetaOrderByWithRelationInput[]
> = {
  identificador: (direccion) => [{ identificador: direccion }],
  unidad: (direccion) => [{ unidadCustodia: { codigo: direccion } }, { identificador: 'asc' }],
  responsable: (direccion) => [
    { responsableCustodia: { name: direccion } },
    { identificador: 'asc' },
  ],
  entrega: (direccion) => [{ fechaEntrega: direccion }, { identificador: 'asc' }],
  limite: (direccion) => [{ fechaLimiteRendicion: direccion }, { identificador: 'asc' }],
  atraso: (direccion) => [
    { fechaLimiteRendicion: direccion === 'desc' ? 'asc' : 'desc' },
    { identificador: 'asc' },
  ],
  monto: (direccion) => [{ montoInicial: direccion }, { identificador: 'asc' }],
};

/** La condición de cada valor de los filtros propios. */
function condicionDelFiltro(
  filtros: Readonly<Partial<Record<Filtro, string>>>,
  hoy: Date,
): Prisma.TarjetaWhereInput[] {
  const condiciones: Prisma.TarjetaWhereInput[] = [];
  if (filtros.atraso === 'CON_ATRASO') condiciones.push({ fechaLimiteRendicion: { lt: hoy } });
  if (filtros.atraso === 'SIN_ATRASO') condiciones.push({ fechaLimiteRendicion: { gte: hoy } });
  if (filtros.rendicion === NINGUNA) {
    condiciones.push({ rendiciones: { none: { estado: { in: [...ESTADOS_EN_CURSO] } } } });
  } else if (filtros.rendicion) {
    condiciones.push({ rendiciones: { some: { estado: filtros.rendicion as EstadoRendicion } } });
  }
  return condiciones;
}

export const REPORTE_DE_TARJETAS_PENDIENTES_DE_RENDICION = definirReporte<
  FilaDePendiente,
  Filtro
>({
  tipo: 'detalle',
  clave: 'tarjetas-pendientes-de-rendicion',
  titulo: 'Reporte de tarjetas pendientes de rendición',
  descripcion:
    'Las tarjetas entregadas que todavía no tienen su rendición final resuelta, con su fecha límite, sus días de atraso y la rendición en curso.',
  requisitos: ['H.5'],
  periodo: { referencia: 'la fecha de entrega', tipo: 'dia' },
  filtros: {
    atraso: {
      etiqueta: 'Atraso',
      tipo: 'lista',
      valores: ATRASOS,
      opciones: (usuario) => {
        exigirPermiso(usuario, PERMISO_DE_REPORTES);
        return Promise.resolve([
          { valor: 'CON_ATRASO', etiqueta: 'Con atraso' },
          { valor: 'SIN_ATRASO', etiqueta: 'Sin atraso' },
        ]);
      },
    },
    rendicion: {
      etiqueta: 'Rendición en curso',
      tipo: 'lista',
      valores: [NINGUNA, ...ESTADOS_EN_CURSO],
      opciones: async (usuario) => [
        { valor: NINGUNA, etiqueta: 'Ninguna' },
        ...(await opcionesDeEstados(usuario, 'RENDICION', ESTADOS_EN_CURSO)),
      ],
    },
  },
  columnas: [
    {
      clave: 'identificador',
      titulo: 'Identificador',
      tipo: 'texto',
      valor: (fila) => fila.identificador,
      enlace: (fila) => `/tarjetas/${fila.tarjetaId}`,
      ordenable: true,
    },
    {
      clave: 'unidad',
      titulo: 'Unidad',
      tipo: 'texto',
      valor: (fila) => fila.unidad,
      ordenable: true,
    },
    {
      clave: 'responsable',
      titulo: 'Responsable',
      tipo: 'texto',
      valor: (fila) => fila.responsable,
      ordenable: true,
    },
    {
      clave: 'entrega',
      titulo: 'Fecha de entrega',
      tipo: 'dia',
      valor: (fila) => fila.fechaEntrega,
      ordenable: true,
    },
    {
      clave: 'limite',
      titulo: 'Fecha límite de rendición',
      tipo: 'dia',
      valor: (fila) => fila.fechaLimite,
      ordenable: true,
    },
    {
      clave: 'atraso',
      titulo: 'Días de atraso',
      tipo: 'entero',
      valor: (fila) => fila.atraso,
      ordenable: true,
    },
    {
      clave: 'rendicion',
      titulo: 'Rendición en curso',
      tipo: 'estado',
      valor: (fila) => fila.rendicion,
    },
    {
      clave: 'monto',
      titulo: 'Monto asignado',
      tipo: 'monto',
      valor: (fila) => fila.monto,
      ordenable: true,
      totalizar: true,
    },
    {
      clave: 'saldo',
      titulo: 'Saldo disponible',
      tipo: 'monto',
      valor: (fila) => fila.saldo,
      totalizar: true,
    },
  ],
  ordenPorDefecto: { clave: 'atraso', direccion: 'desc' },
  claveDeFila: (fila) => fila.tarjetaId,

  async consultar(entrada, orden, pagina) {
    const hoy = diaEnChileComoFecha(new Date());
    const where: Prisma.TarjetaWhereInput = {
      estado: { in: [...ESTADOS_CON_RENDICION_PENDIENTE] },
      // La entrega pone la persona, el día y la fecha límite juntos (`CHECK`).
      responsableCustodiaId: { not: null },
      fechaEntrega: entrada.periodo ?? { not: null },
      unidadCustodia: entrada.unidades,
      rendiciones: { none: { tipo: 'FINAL', estado: { in: ESTADOS_RESUELTOS } } },
      AND: condicionDelFiltro(entrada.filtros, hoy),
    };
    const ordenar = ORDENES[orden.clave] ?? ORDENES.atraso;
    if (!ordenar) throw new Error(`El reporte no se ordena por «${orden.clave}».`);
    const [total, suma, filas, etiquetas] = await Promise.all([
      db.tarjeta.count({ where }),
      db.tarjeta.aggregate({ where, _sum: { montoInicial: true, totalGastado: true } }),
      db.tarjeta.findMany({
        where,
        orderBy: ordenar(orden.direccion),
        ...(pagina ? { skip: pagina.saltar, take: pagina.tomar } : {}),
        select: {
          id: true,
          identificador: true,
          montoInicial: true,
          totalGastado: true,
          fechaEntrega: true,
          fechaLimiteRendicion: true,
          unidadCustodia: { select: { codigo: true, nombre: true } },
          responsableCustodia: { select: { name: true } },
          rendiciones: {
            where: { estado: { in: [...ESTADOS_EN_CURSO] } },
            select: { estado: true, tipo: true },
            take: 1,
          },
        },
      }),
      etiquetasDeEstados(entrada.usuario, PERMISO_DE_REPORTES, 'RENDICION'),
    ]);

    /** La rendición en curso con su etiqueta vigente y, si ya se envió, si es parcial o final. */
    const enCurso = (rendicion: { estado: EstadoRendicion; tipo: string | null } | undefined) => {
      if (!rendicion) return { etiqueta: 'Ninguna', tono: 'neutro' as const };
      const estado = etiquetas.get(rendicion.estado) ?? {
        etiqueta: rendicion.estado,
        tono: 'neutro' as const,
      };
      if (!rendicion.tipo) return estado;
      const tipo = rendicion.tipo === 'FINAL' ? 'final' : 'parcial';
      return { ...estado, etiqueta: `${estado.etiqueta} (${tipo})` };
    };

    return {
      filas: filas.map((tarjeta) => ({
        tarjetaId: tarjeta.id,
        identificador: tarjeta.identificador,
        unidad: `${tarjeta.unidadCustodia.codigo} · ${tarjeta.unidadCustodia.nombre}`,
        responsable: tarjeta.responsableCustodia?.name ?? '',
        fechaEntrega: tarjeta.fechaEntrega,
        fechaLimite: tarjeta.fechaLimiteRendicion,
        atraso: tarjeta.fechaLimiteRendicion
          ? diasDeAtraso(tarjeta.fechaLimiteRendicion, hoy)
          : null,
        rendicion: enCurso(tarjeta.rendiciones[0]),
        monto: tarjeta.montoInicial,
        saldo: saldoDisponible(tarjeta),
      })),
      total,
      totales: {
        monto: suma._sum.montoInicial ?? 0,
        // RN-69 es una resta: el saldo de todas las tarjetas es el de la suma de sus totales.
        saldo: saldoDisponible({
          montoInicial: suma._sum.montoInicial ?? 0,
          totalGastado: suma._sum.totalGastado ?? 0,
        }),
      },
    };
  },
});

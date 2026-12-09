import type { EstadoAsignacion, Prisma } from '@/generated/prisma/client';
import type { EstadoDeCelda } from '@/lib/reportes';
import { db } from '@/server/db';
import { etiquetasDeEstados } from '@/server/consultas/estados';
import { PERMISO_DE_REPORTES } from '@/server/consultas/reportes';

import { definirReporte, type DireccionDeOrden } from './definicion';
import { opcionesDeCentros, opcionesDeEstados } from './opciones';

/**
 * Reporte de tarjetas asignadas (H.3; docs/05-reglas-de-negocio.md, sección 10): una fila por
 * tarjeta en una asignación vigente, con el responsable, el centro de responsabilidad, el estado de
 * la asignación y la fecha de entrega. No cuenta las asignaciones anuladas ni las tarjetas que
 * salieron de su asignación (RN-06, RN-33). El período se aplica a la fecha de asignación, en días
 * de Chile, y la unidad es la de destino, la del centro de responsabilidad, que custodia las
 * tarjetas. Los montos son los asignados de cada tarjeta al momento de la asignación.
 */

/** Los estados de una asignación vigente: la anulada no cuenta. */
const ESTADOS_VIGENTES = ['EMITIDA', 'ENTREGADA', 'RECIBIDA'] as const;

type FilaDeAsignada = {
  asignacionId: string;
  tarjetaId: string;
  identificador: string;
  folio: string;
  fechaAsignacion: Date;
  responsable: string;
  centro: string;
  estado: EstadoDeCelda;
  fechaEntrega: Date | null;
  monto: number;
};

type Filtro = 'estado' | 'centro';

/** El orden de cada columna ordenable. La tarjeta desempata: es una sola por asignación. */
const ORDENES: Record<
  string,
  (direccion: DireccionDeOrden) => Prisma.AsignacionTarjetaOrderByWithRelationInput[]
> = {
  identificador: (direccion) => [{ tarjeta: { identificador: direccion } }],
  folio: (direccion) => [
    { asignacion: { folio: direccion } },
    { tarjeta: { identificador: 'asc' } },
  ],
  fecha: (direccion) => [
    { asignacion: { fechaAsignacion: direccion } },
    { asignacion: { folio: direccion } },
    { tarjeta: { identificador: 'asc' } },
  ],
  responsable: (direccion) => [
    { asignacion: { responsable: { name: direccion } } },
    { asignacion: { fechaAsignacion: 'desc' } },
    { tarjeta: { identificador: 'asc' } },
  ],
  entrega: (direccion) => [
    { asignacion: { fechaEntrega: { sort: direccion, nulls: 'last' } } },
    { asignacion: { fechaAsignacion: 'desc' } },
    { tarjeta: { identificador: 'asc' } },
  ],
  monto: (direccion) => [
    { monto: direccion },
    { asignacion: { fechaAsignacion: 'desc' } },
    { tarjeta: { identificador: 'asc' } },
  ],
};

export const REPORTE_DE_TARJETAS_ASIGNADAS = definirReporte<FilaDeAsignada, Filtro>({
  tipo: 'detalle',
  clave: 'tarjetas-asignadas',
  titulo: 'Reporte de tarjetas asignadas',
  descripcion:
    'Las tarjetas de las asignaciones vigentes, con su responsable, su centro de responsabilidad y su fecha de entrega.',
  requisitos: ['H.3'],
  periodo: { referencia: 'la fecha de asignación', tipo: 'instante' },
  filtros: {
    estado: {
      etiqueta: 'Estado de la asignación',
      tipo: 'lista',
      valores: ESTADOS_VIGENTES,
      opciones: (usuario) => opcionesDeEstados(usuario, 'ASIGNACION', ESTADOS_VIGENTES),
    },
    centro: {
      etiqueta: 'Centro de responsabilidad',
      tipo: 'registro',
      opciones: opcionesDeCentros,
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
      clave: 'folio',
      titulo: 'Folio',
      tipo: 'texto',
      valor: (fila) => fila.folio,
      enlace: (fila) => `/asignaciones/${fila.asignacionId}`,
      ordenable: true,
    },
    {
      clave: 'fecha',
      titulo: 'Fecha de asignación',
      tipo: 'fechaHora',
      valor: (fila) => fila.fechaAsignacion,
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
      clave: 'centro',
      titulo: 'Centro de responsabilidad',
      tipo: 'texto',
      valor: (fila) => fila.centro,
    },
    { clave: 'estado', titulo: 'Estado', tipo: 'estado', valor: (fila) => fila.estado },
    {
      clave: 'entrega',
      titulo: 'Fecha de entrega',
      tipo: 'dia',
      valor: (fila) => fila.fechaEntrega,
      ordenable: true,
    },
    {
      clave: 'monto',
      titulo: 'Monto asignado',
      tipo: 'monto',
      valor: (fila) => fila.monto,
      ordenable: true,
      totalizar: true,
    },
  ],
  ordenPorDefecto: { clave: 'fecha', direccion: 'desc' },
  claveDeFila: (fila) => `${fila.asignacionId}:${fila.tarjetaId}`,

  async consultar(entrada, orden, pagina) {
    const { estado, centro } = entrada.filtros;
    const where: Prisma.AsignacionTarjetaWhereInput = {
      activa: true,
      asignacion: {
        estado: estado ? (estado as EstadoAsignacion) : { in: [...ESTADOS_VIGENTES] },
        unidadDestino: entrada.unidades,
        ...(entrada.periodo ? { fechaAsignacion: entrada.periodo } : {}),
        ...(centro ? { centroResponsabilidadId: centro } : {}),
      },
    };
    const ordenar = ORDENES[orden.clave] ?? ORDENES.fecha;
    if (!ordenar) throw new Error(`El reporte no se ordena por «${orden.clave}».`);
    const [total, suma, filas, etiquetas] = await Promise.all([
      db.asignacionTarjeta.count({ where }),
      db.asignacionTarjeta.aggregate({ where, _sum: { monto: true } }),
      db.asignacionTarjeta.findMany({
        where,
        orderBy: ordenar(orden.direccion),
        ...(pagina ? { skip: pagina.saltar, take: pagina.tomar } : {}),
        select: {
          monto: true,
          tarjeta: { select: { id: true, identificador: true } },
          asignacion: {
            select: {
              id: true,
              folio: true,
              fechaAsignacion: true,
              fechaEntrega: true,
              estado: true,
              responsable: { select: { name: true } },
              centroResponsabilidad: { select: { codigo: true, nombre: true } },
            },
          },
        },
      }),
      etiquetasDeEstados(entrada.usuario, PERMISO_DE_REPORTES, 'ASIGNACION'),
    ]);
    return {
      filas: filas.map(({ monto, tarjeta, asignacion }) => ({
        asignacionId: asignacion.id,
        tarjetaId: tarjeta.id,
        identificador: tarjeta.identificador,
        folio: asignacion.folio,
        fechaAsignacion: asignacion.fechaAsignacion,
        responsable: asignacion.responsable.name,
        centro: `${asignacion.centroResponsabilidad.codigo} · ${asignacion.centroResponsabilidad.nombre}`,
        estado: etiquetas.get(asignacion.estado) ?? { etiqueta: asignacion.estado, tono: 'neutro' },
        fechaEntrega: asignacion.fechaEntrega,
        monto,
      })),
      total,
      totales: { monto: suma._sum.monto ?? 0 },
    };
  },
});

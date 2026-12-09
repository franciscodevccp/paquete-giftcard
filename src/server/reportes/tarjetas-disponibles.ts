import type { Dia } from '@/lib/fechas';
import { nombreDeRegion } from '@/lib/regiones';
import { db } from '@/server/db';

import { definirReporte } from './definicion';

/**
 * Reporte de tarjetas disponibles (H.2; docs/05-reglas-de-negocio.md, sección 10): las tarjetas que
 * hoy están Disponibles, por unidad que las custodia, con su cantidad, su monto y el vencimiento
 * más cercano. Las bases no le dan fecha de referencia («sin período»), pero todo reporte tiene
 * filtro de período (RN-125): se aplica a la fecha de adquisición (supuesto de T9.2). Cada fila
 * lleva al listado de tarjetas con el estado Disponible, esa unidad y esas fechas, que muestra las
 * mismas tarjetas (RN-129).
 */

type FilaDeDisponibles = {
  unidadId: string;
  unidad: string;
  region: string | null;
  cantidad: number;
  monto: number;
  proximoVencimiento: Date | null;
  /** El listado de tarjetas con los mismos filtros. */
  listado: string;
};

function textoDeDia(dia: Dia): string {
  return `${dia.anio}-${String(dia.mes).padStart(2, '0')}-${String(dia.dia).padStart(2, '0')}`;
}

export const REPORTE_DE_TARJETAS_DISPONIBLES = definirReporte<FilaDeDisponibles>({
  tipo: 'resumen',
  clave: 'tarjetas-disponibles',
  titulo: 'Reporte de tarjetas disponibles',
  descripcion:
    'Las tarjetas que hoy están disponibles, por unidad que las custodia, con su cantidad, su monto y el vencimiento más cercano.',
  requisitos: ['H.2'],
  periodo: { referencia: 'la fecha de adquisición', tipo: 'dia' },
  columnas: [
    {
      clave: 'unidad',
      titulo: 'Unidad que custodia',
      tipo: 'texto',
      valor: (fila) => fila.unidad,
      enlace: (fila) => fila.listado,
      ordenable: true,
    },
    {
      clave: 'region',
      titulo: 'Región',
      tipo: 'texto',
      valor: (fila) => fila.region,
      ordenable: true,
    },
    {
      clave: 'cantidad',
      titulo: 'Cantidad de tarjetas',
      tipo: 'entero',
      valor: (fila) => fila.cantidad,
      ordenable: true,
      totalizar: true,
    },
    {
      clave: 'monto',
      titulo: 'Monto disponible',
      tipo: 'monto',
      valor: (fila) => fila.monto,
      ordenable: true,
      totalizar: true,
    },
    {
      clave: 'vencimiento',
      titulo: 'Próximo vencimiento',
      tipo: 'dia',
      valor: (fila) => fila.proximoVencimiento,
      ordenable: true,
    },
  ],
  ordenPorDefecto: { clave: 'unidad', direccion: 'asc' },
  claveDeFila: (fila) => fila.unidadId,

  async resumir(entrada) {
    const grupos = await db.tarjeta.groupBy({
      by: ['unidadCustodiaId'],
      where: {
        estado: 'DISPONIBLE',
        unidadCustodia: entrada.unidades,
        ...(entrada.periodo ? { fechaAdquisicion: entrada.periodo } : {}),
      },
      _count: { _all: true },
      // Una tarjeta Disponible no tiene gastos ni reintegros: su saldo es su monto (RN-69).
      _sum: { montoInicial: true },
      _min: { fechaVencimiento: true },
    });
    if (grupos.length === 0) return [];

    const unidades = await db.unidadOrganizacional.findMany({
      where: { id: { in: grupos.map((grupo) => grupo.unidadCustodiaId) } },
      select: { id: true, codigo: true, nombre: true, regionCodigo: true },
    });
    const porId = new Map(unidades.map((unidad) => [unidad.id, unidad]));
    const { desde, hasta } = entrada.dias;
    return grupos.map((grupo) => {
      const unidad = porId.get(grupo.unidadCustodiaId);
      const parametros = new URLSearchParams({
        estado: 'DISPONIBLE',
        unidad: grupo.unidadCustodiaId,
        ...(desde ? { desde: textoDeDia(desde) } : {}),
        ...(hasta ? { hasta: textoDeDia(hasta) } : {}),
      });
      return {
        unidadId: grupo.unidadCustodiaId,
        unidad: unidad ? `${unidad.codigo} · ${unidad.nombre}` : '',
        region: nombreDeRegion(unidad?.regionCodigo),
        cantidad: grupo._count._all,
        monto: grupo._sum.montoInicial ?? 0,
        proximoVencimiento: grupo._min.fechaVencimiento,
        listado: `/tarjetas?${parametros.toString()}`,
      };
    });
  },
});

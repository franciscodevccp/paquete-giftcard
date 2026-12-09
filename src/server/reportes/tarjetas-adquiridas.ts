import type { Prisma } from '@/generated/prisma/client';
import {
  etiquetaDeOrigen,
  etiquetaDeProveedor,
  NOMBRES_DE_TIPO_DE_ORIGEN,
  TIPOS_DE_ORIGEN,
  type TipoDeOrigen,
} from '@/lib/catalogos-de-adquisicion';
import { db } from '@/server/db';

import { definirReporte } from './definicion';
import { opcionesDeProveedores } from './opciones';

/**
 * Reporte de tarjetas adquiridas (H.1; docs/05-reglas-de-negocio.md, sección 10): todas las tarjetas
 * registradas, en cualquier estado, por proveedor y por orden de compra u otro origen de la
 * adquisición, con su cantidad y su monto. El período se aplica a la fecha de adquisición, y la
 * unidad es la que custodia cada tarjeta. Cada fila suma las mismas tarjetas que muestra el listado
 * `/tarjetas` con ese proveedor, ese origen y esas fechas (RN-129).
 */

type FilaDeAdquisicion = {
  clave: string;
  proveedor: string;
  origen: string;
  cantidad: number;
  monto: number;
};

type Filtro = 'proveedor' | 'tipoDeOrigen';

export const REPORTE_DE_TARJETAS_ADQUIRIDAS = definirReporte<FilaDeAdquisicion, Filtro>({
  tipo: 'resumen',
  clave: 'tarjetas-adquiridas',
  titulo: 'Reporte de tarjetas adquiridas',
  descripcion:
    'Las tarjetas registradas por proveedor y por orden de compra u otro origen de la adquisición, con su cantidad y su monto.',
  requisitos: ['H.1'],
  periodo: { referencia: 'la fecha de adquisición', tipo: 'dia' },
  filtros: {
    proveedor: { etiqueta: 'Proveedor', tipo: 'registro', opciones: opcionesDeProveedores },
    tipoDeOrigen: {
      etiqueta: 'Tipo de origen',
      tipo: 'lista',
      valores: TIPOS_DE_ORIGEN,
      opciones: () =>
        Promise.resolve(
          TIPOS_DE_ORIGEN.map((tipo) => ({
            valor: tipo,
            etiqueta: NOMBRES_DE_TIPO_DE_ORIGEN[tipo],
          })),
        ),
    },
  },
  columnas: [
    {
      clave: 'proveedor',
      titulo: 'Proveedor',
      tipo: 'texto',
      valor: (fila) => fila.proveedor,
      ordenable: true,
    },
    {
      clave: 'origen',
      titulo: 'Orden de compra u origen',
      tipo: 'texto',
      valor: (fila) => fila.origen,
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
      titulo: 'Monto adquirido',
      tipo: 'monto',
      valor: (fila) => fila.monto,
      ordenable: true,
      totalizar: true,
    },
  ],
  ordenPorDefecto: { clave: 'proveedor', direccion: 'asc' },
  claveDeFila: (fila) => fila.clave,

  async resumir(entrada) {
    const { proveedor, tipoDeOrigen } = entrada.filtros;
    const where: Prisma.TarjetaWhereInput = {
      unidadCustodia: entrada.unidades,
      ...(entrada.periodo ? { fechaAdquisicion: entrada.periodo } : {}),
      ...(proveedor ? { proveedorId: proveedor } : {}),
      ...(tipoDeOrigen ? { origen: { tipo: tipoDeOrigen as TipoDeOrigen } } : {}),
    };
    const grupos = await db.tarjeta.groupBy({
      by: ['proveedorId', 'origenId'],
      where,
      _count: { _all: true },
      _sum: { montoInicial: true },
    });
    if (grupos.length === 0) return [];

    const [proveedores, origenes] = await Promise.all([
      db.proveedor.findMany({
        where: { id: { in: [...new Set(grupos.map((grupo) => grupo.proveedorId))] } },
        select: { id: true, rut: true, razonSocial: true, nombreFantasia: true },
      }),
      db.origenAdquisicion.findMany({
        where: { id: { in: [...new Set(grupos.map((grupo) => grupo.origenId))] } },
        select: { id: true, tipo: true, numero: true },
      }),
    ]);
    const nombreDelProveedor = new Map(
      proveedores.map((fila) => [fila.id, etiquetaDeProveedor(fila)]),
    );
    const nombreDelOrigen = new Map(origenes.map((fila) => [fila.id, etiquetaDeOrigen(fila)]));
    return grupos.map((grupo) => ({
      clave: `${grupo.proveedorId}:${grupo.origenId}`,
      proveedor: nombreDelProveedor.get(grupo.proveedorId) ?? '',
      origen: nombreDelOrigen.get(grupo.origenId) ?? '',
      cantidad: grupo._count._all,
      monto: grupo._sum.montoInicial ?? 0,
    }));
  },
});

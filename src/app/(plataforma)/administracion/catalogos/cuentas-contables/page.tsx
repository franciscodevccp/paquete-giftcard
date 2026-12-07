import type { Metadata } from 'next';
import Link from 'next/link';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { Button } from '@/components/ui/button';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  LISTADO_DE_CUENTAS,
  listarCuentas,
  type FilaDeCuenta,
  type OrdenDeCuentas,
} from '@/server/consultas/catalogos-de-adquisicion';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Cuentas contables' };

const RUTA = '/administracion/catalogos/cuentas-contables';

/** Cuentas contables (C.6) con que se registran las tarjetas. */
export default async function CuentasContables({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoNacionalEnPagina('admin.catalogos');
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_CUENTAS);
  const { filas, total } = await listarCuentas(usuario, parametros);

  const columnas: ColumnaDeTabla<FilaDeCuenta, OrdenDeCuentas>[] = [
    {
      clave: 'codigo',
      titulo: 'Código',
      orden: 'codigo',
      celda: (fila) => (
        <Link href={`${RUTA}/${fila.id}`} className="whitespace-nowrap hover:underline">
          {fila.codigo}
        </Link>
      ),
    },
    { clave: 'nombre', titulo: 'Nombre', orden: 'nombre', celda: (fila) => fila.nombre },
    {
      clave: 'estado',
      titulo: 'Estado',
      celda: (fila) =>
        fila.activa ? (
          <EtiquetaEstado etiqueta="Activa" tono="exito" />
        ) : (
          <EtiquetaEstado etiqueta="Desactivada" tono="neutro" />
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/administracion/catalogos">Catálogos</EnlaceDeRegreso>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Cuentas contables</h1>
          <p className="text-muted-foreground">
            Cuentas contables con que se registran las tarjetas.
          </p>
        </div>
        <Button asChild>
          <Link href={`${RUTA}/nuevo`}>Nueva cuenta contable</Link>
        </Button>
      </div>

      <FiltrosDeListado
        etiquetaDeBusqueda="Buscar por código o nombre"
        filtros={[
          {
            clave: 'estado',
            etiqueta: 'Estado',
            opciones: [
              { valor: 'activas', etiqueta: 'Activas' },
              { valor: 'desactivadas', etiqueta: 'Desactivadas' },
            ],
          },
        ]}
      />

      <TablaPaginada
        titulo="Cuentas contables"
        ruta={RUTA}
        columnas={columnas}
        filas={filas}
        claveDeFila={(fila) => fila.id}
        total={total}
        parametros={parametros}
        busqueda={busqueda}
        vacio={{
          titulo: 'No hay cuentas contables',
          descripcion:
            'No hay cuentas que coincidan con la búsqueda o el filtro. Para crear una, use «Nueva cuenta contable».',
        }}
      />
    </div>
  );
}

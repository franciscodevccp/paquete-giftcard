import type { Metadata } from 'next';
import Link from 'next/link';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { Button } from '@/components/ui/button';
import { formatearEntero } from '@/lib/formato';
import {
  enlaceDeListado,
  leerParametrosDeListado,
  type ParametrosDeBusqueda,
} from '@/lib/listados';
import { nombreDeRegion, REGIONES } from '@/lib/regiones';
import { NOMBRES_DE_TIPO, TIPOS_DE_UNIDAD } from '@/lib/unidades';
import {
  LISTADO_DE_UNIDADES,
  listarUnidades,
  type FilaDeUnidad,
  type OrdenDeUnidades,
} from '@/server/consultas/unidades';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Unidades organizacionales' };

const RUTA = '/administracion/unidades';

/**
 * Unidades organizacionales (J.9, L.5): el árbol de unidades del alcance del usuario, con búsqueda,
 * filtros y orden. Desde aquí se crean unidades, de a una o con carga masiva.
 */
export default async function Unidades({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('admin.unidades');
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_UNIDADES);
  const { filas, total } = await listarUnidades(usuario, parametros);
  const enArbol = parametros.orden === 'arbol';

  const columnas: ColumnaDeTabla<FilaDeUnidad, OrdenDeUnidades>[] = [
    {
      clave: 'nombre',
      titulo: 'Unidad',
      orden: 'nombre',
      celda: (fila) => (
        // En orden de árbol, cada nivel se corre a la derecha bajo su unidad superior.
        <span className="block" style={enArbol ? { paddingLeft: `${fila.nivel * 1.25}rem` } : {}}>
          <Link href={`${RUTA}/${fila.id}`} className="hover:underline">
            {fila.nombre}
          </Link>
        </span>
      ),
    },
    { clave: 'codigo', titulo: 'Código', orden: 'codigo', celda: (fila) => fila.codigo },
    { clave: 'tipo', titulo: 'Tipo', celda: (fila) => NOMBRES_DE_TIPO[fila.tipo] },
    {
      clave: 'superior',
      titulo: 'Unidad superior',
      celda: (fila) => fila.superior?.nombre ?? '—',
    },
    {
      clave: 'region',
      titulo: 'Región',
      celda: (fila) => (fila.regionCodigo ? nombreDeRegion(fila.regionCodigo) : '—'),
    },
    {
      clave: 'centros',
      titulo: 'Centros de responsabilidad activos',
      alineacion: 'derecha',
      celda: (fila) => formatearEntero(fila.centrosActivos),
    },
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
      <EnlaceDeRegreso href="/administracion">Administración</EnlaceDeRegreso>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Unidades organizacionales</h1>
          <p className="text-muted-foreground">
            Dirección Nacional, direcciones regionales, residencias familiares y programas.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href={`${RUTA}/nueva`}>Nueva unidad</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={`${RUTA}/carga-masiva`}>Carga masiva</Link>
          </Button>
        </div>
      </div>

      <FiltrosDeListado
        etiquetaDeBusqueda="Buscar por nombre o código"
        filtros={[
          {
            clave: 'tipo',
            etiqueta: 'Tipo',
            opciones: TIPOS_DE_UNIDAD.map((tipo) => ({
              valor: tipo,
              etiqueta: NOMBRES_DE_TIPO[tipo],
            })),
          },
          {
            clave: 'region',
            etiqueta: 'Región',
            opciones: REGIONES.map((region) => ({ valor: region.codigo, etiqueta: region.nombre })),
          },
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

      {!enArbol && (
        <p className="text-sm">
          <Link
            href={enlaceDeListado(RUTA, busqueda, { orden: null, dir: null, pagina: null })}
            className="inline-flex min-h-11 items-center underline md:min-h-0"
          >
            Ver en orden de árbol
          </Link>
        </p>
      )}

      <TablaPaginada
        titulo="Unidades organizacionales"
        ruta={RUTA}
        columnas={columnas}
        filas={filas}
        claveDeFila={(fila) => fila.id}
        total={total}
        parametros={parametros}
        busqueda={busqueda}
        vacio={{
          titulo: 'No hay unidades',
          descripcion:
            'No hay unidades que coincidan con la búsqueda o los filtros, o ninguna está dentro de su alcance.',
        }}
      />
    </div>
  );
}

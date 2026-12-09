import { CircleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { Button } from '@/components/ui/button';
import { NOMBRES_DE_ALCANCE } from '@/lib/flujos';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  LISTADO_DE_FLUJOS,
  listarFlujos,
  type FilaDeFlujo,
  type OrdenDeFlujos,
} from '@/server/consultas/flujos';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Flujos de aprobación' };

const RUTA = '/administracion/flujos';

/**
 * Flujos de aprobación (G.1, L.3, J.12): los flujos con su prioridad, sus condiciones y sus niveles,
 * de mayor a menor prioridad, que es el orden en que se revisan al enviar una rendición (RN-50).
 */
export default async function FlujosDeAprobacion({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoNacionalEnPagina('admin.flujos');
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_FLUJOS);
  const { filas, total } = await listarFlujos(usuario, parametros);

  const columnas: ColumnaDeTabla<FilaDeFlujo, OrdenDeFlujos>[] = [
    {
      clave: 'prioridad',
      titulo: 'Prioridad',
      orden: 'prioridad',
      alineacion: 'derecha',
      celda: (fila) => fila.prioridad,
    },
    {
      clave: 'nombre',
      titulo: 'Flujo',
      orden: 'nombre',
      celda: (fila) => (
        <div className="max-w-56 space-y-1 whitespace-normal [overflow-wrap:anywhere]">
          <Link href={`${RUTA}/${fila.id}`} className="font-medium hover:underline">
            {fila.nombre}
          </Link>
          {fila.avisos.map((aviso) => (
            <p key={aviso} className="flex gap-1.5 text-xs text-amber-800">
              <CircleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
              {aviso}
            </p>
          ))}
        </div>
      ),
    },
    {
      clave: 'condiciones',
      titulo: 'Condiciones',
      celda: (fila) => (
        <ul className="max-w-56 space-y-0.5 whitespace-normal">
          {fila.condiciones.map((condicion) => (
            <li key={condicion}>{condicion}</li>
          ))}
        </ul>
      ),
    },
    {
      clave: 'niveles',
      titulo: 'Niveles',
      celda: (fila) => (
        <ol className="max-w-72 space-y-0.5 whitespace-normal">
          {fila.niveles.map((nivel) => (
            <li key={nivel.orden}>
              {nivel.orden}. {nivel.rol}{' '}
              <span className="text-muted-foreground">({NOMBRES_DE_ALCANCE[nivel.alcance]})</span>
            </li>
          ))}
        </ol>
      ),
    },
    {
      clave: 'estado',
      titulo: 'Estado',
      celda: (fila) =>
        fila.activo ? (
          <EtiquetaEstado etiqueta="Activo" tono="exito" />
        ) : (
          <EtiquetaEstado etiqueta="Desactivado" tono="neutro" />
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/administracion">Administración</EnlaceDeRegreso>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Flujos de aprobación</h1>
          <p className="max-w-3xl text-muted-foreground">
            Al enviar una rendición se aplica el flujo activo de mayor prioridad cuyas condiciones
            cumple, y la rendición pasa por sus niveles en orden. Siempre hay un flujo general, sin
            condiciones. Cambiar un flujo no afecta a las rendiciones ya enviadas.
          </p>
        </div>
        <Button asChild>
          <Link href={`${RUTA}/nuevo`}>Nuevo flujo</Link>
        </Button>
      </div>

      <FiltrosDeListado
        etiquetaDeBusqueda="Buscar por nombre"
        filtros={[
          {
            clave: 'estado',
            etiqueta: 'Estado',
            opciones: [
              { valor: 'activos', etiqueta: 'Activos' },
              { valor: 'desactivados', etiqueta: 'Desactivados' },
            ],
          },
        ]}
      />

      <TablaPaginada
        titulo="Flujos de aprobación"
        ruta={RUTA}
        columnas={columnas}
        filas={filas}
        claveDeFila={(fila) => fila.id}
        total={total}
        parametros={parametros}
        busqueda={busqueda}
        vacio={{
          titulo: 'No hay flujos',
          descripcion: 'No hay flujos de aprobación que coincidan con la búsqueda o los filtros.',
        }}
      />
    </div>
  );
}

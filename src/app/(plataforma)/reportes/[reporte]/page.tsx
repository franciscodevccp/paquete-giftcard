import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { ExportarReporte } from '@/components/reportes/exportar-reporte';
import { PantallaDeReporte } from '@/components/reportes/pantalla-de-reporte';
import { enlaceDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  PERMISO_DE_REPORTES,
  consultarReporte,
  opcionesDeReporte,
} from '@/server/consultas/reportes';
import { tienePermiso } from '@/server/permisos/verificar';
import { buscarReporte } from '@/server/reportes/catalogo';
import { leerParametrosDeReporte } from '@/server/reportes/parametros';
import {
  motivoParaNoExportarReporte,
  type FormatoDeExportacion,
} from '@/server/servicios/exportacion-de-reportes';
import { exigirPermisoEnPagina } from '@/server/sesion';

type Propiedades = {
  params: Promise<{ reporte: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
};

export async function generateMetadata({ params }: Propiedades): Promise<Metadata> {
  const reporte = buscarReporte((await params).reporte);
  return { title: reporte?.titulo ?? 'Reportes' };
}

/**
 * Pantalla de un reporte (T9.1; docs/06-modulos-y-pantallas.md, «10. Reportes»): la misma para
 * todos, armada con la definición del reporte. Exige `reportes.ver`, y la consulta aplica su alcance.
 * Una clave que no está en el catálogo responde «no encontrado». Con `reportes.exportar`, ofrece
 * «Exportar a Excel» y «Exportar a PDF» con los mismos parámetros (T9.3; H.12, H.13).
 */
export default async function PaginaDeReporte({ params, searchParams }: Propiedades) {
  const usuario = await exigirPermisoEnPagina(PERMISO_DE_REPORTES);
  const reporte = buscarReporte((await params).reporte);
  if (!reporte) notFound();
  const busqueda = await searchParams;
  const parametros = leerParametrosDeReporte(busqueda, reporte);
  const [consulta, opciones] = await Promise.all([
    consultarReporte(usuario, reporte, parametros),
    opcionesDeReporte(usuario, reporte),
  ]);

  const exportacion = (formato: FormatoDeExportacion) => ({
    href: enlaceDeListado(`/api/exportaciones/reportes/${reporte.clave}/${formato}`, busqueda, {
      pagina: null,
    }),
    motivo: motivoParaNoExportarReporte(
      formato,
      consulta.resultado.total,
      consulta.periodoInvertido,
    ),
  });

  return (
    <PantallaDeReporte
      reporte={reporte}
      parametros={parametros}
      busqueda={busqueda}
      consulta={consulta}
      opciones={opciones}
      acciones={
        tienePermiso(usuario, 'reportes.exportar') ? (
          <ExportarReporte excel={exportacion('excel')} pdf={exportacion('pdf')} />
        ) : undefined
      }
    />
  );
}

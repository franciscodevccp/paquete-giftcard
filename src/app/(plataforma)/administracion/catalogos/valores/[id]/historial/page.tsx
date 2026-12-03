import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { HistorialDeFicha } from '@/components/auditoria/historial-de-ficha';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import { historialDeValorDeCatalogo, LISTADO_DEL_HISTORIAL } from '@/server/consultas/auditoria';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Historial del valor de catálogo' };

/** Historial de un valor de catálogo (B.4, L.4; docs/06-modulos-y-pantallas.md, regla 8). */
export default async function HistorialDelValor({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoNacionalEnPagina('admin.catalogos');
  const { id } = await params;
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DEL_HISTORIAL);
  const historial = await historialDeValorDeCatalogo(usuario, id, parametros);
  if (!historial) notFound();
  const { registro } = historial;

  return (
    <HistorialDeFicha
      regreso={{
        href: `/administracion/catalogos/${registro.catalogo.id}`,
        texto: registro.catalogo.nombre,
      }}
      titulo={registro.nombre}
      ruta={`/administracion/catalogos/valores/${registro.id}`}
      descripcion="Cambios de este valor del catálogo, del más reciente al más antiguo."
      historial={historial}
      parametros={parametros}
      busqueda={busqueda}
      enlazarAlDetalle={tienePermiso(usuario, 'auditoria.ver_bitacora')}
    />
  );
}

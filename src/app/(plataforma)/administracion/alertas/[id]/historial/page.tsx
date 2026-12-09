import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { HistorialDeFicha } from '@/components/auditoria/historial-de-ficha';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import { historialDeReglaDeAlerta, LISTADO_DEL_HISTORIAL } from '@/server/consultas/auditoria';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Historial de la regla de alerta' };

/** Historial de una regla de alerta (B.4, RN-95; docs/06-modulos-y-pantallas.md, regla 8). */
export default async function HistorialDeLaReglaDeAlerta({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoNacionalEnPagina('alertas.configurar');
  const { id } = await params;
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DEL_HISTORIAL);
  const historial = await historialDeReglaDeAlerta(usuario, id, parametros);
  if (!historial) notFound();

  return (
    <HistorialDeFicha
      regreso={{ href: '/administracion/alertas', texto: 'Reglas de alerta' }}
      titulo={historial.registro.nombre}
      ruta={`/administracion/alertas/${historial.registro.id}`}
      descripcion="Cambios de esta regla, del más reciente al más antiguo, con los valores anteriores y los nuevos en el detalle de cada evento. Los cambios del umbral están en el historial de su parámetro."
      historial={historial}
      parametros={parametros}
      busqueda={busqueda}
      enlazarAlDetalle={tienePermiso(usuario, 'auditoria.ver_bitacora')}
    />
  );
}

import type { Metadata } from 'next';

import { EventoDeAcceso } from '@/components/auditoria/celdas';
import { NavegacionDeAuditoria } from '@/components/auditoria/navegacion-de-auditoria';
import { BotonExportar } from '@/components/comunes/boton-exportar';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { EVENTOS_DE_ACCESO, METODOS_DE_ACCESO, nombreDe, opcionesDe } from '@/lib/auditoria';
import { formatearFechaHora } from '@/lib/formato';
import {
  enlaceDeListado,
  leerParametrosDeListado,
  type ParametrosDeBusqueda,
} from '@/lib/listados';
import { LISTADO_DE_ACCESOS, listarAccesos, type FilaDeAcceso } from '@/server/consultas/auditoria';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirPermisoEnPagina } from '@/server/sesion';
import { motivoParaNoExportar } from '@/server/servicios/exportaciones';

export const metadata: Metadata = { title: 'Registro de accesos' };

const RUTA = '/auditoria/accesos';

/**
 * Registro de accesos (B.3): ingresos, intentos fallidos, cierres, expiraciones, bloqueos y
 * recuperaciones, con su IP y su navegador. Solo se lee.
 */
export default async function Accesos({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('auditoria.ver_accesos');
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_ACCESOS);
  const { filas, total } = await listarAccesos(usuario, parametros);

  const columnas: ColumnaDeTabla<FilaDeAcceso, 'fecha'>[] = [
    {
      clave: 'fecha',
      titulo: 'Fecha y hora',
      orden: 'fecha',
      celda: (fila) => <span className="block min-w-36">{formatearFechaHora(fila.fecha)}</span>,
    },
    {
      clave: 'usuario',
      titulo: 'Usuario',
      celda: (fila) => (
        <span className="block min-w-48">
          {fila.usuario?.nombre ?? 'Correo sin cuenta'}
          <span className="block text-xs break-all text-muted-foreground">
            {fila.usuario?.correo ?? fila.correoIntentado ?? '—'}
          </span>
        </span>
      ),
    },
    {
      clave: 'evento',
      titulo: 'Evento',
      celda: (fila) => <EventoDeAcceso evento={fila.evento} />,
    },
    {
      clave: 'metodo',
      titulo: 'Método',
      celda: (fila) => (fila.metodo ? nombreDe(METODOS_DE_ACCESO, fila.metodo) : '—'),
    },
    {
      clave: 'detalle',
      titulo: 'Detalle',
      celda: (fila) => <span className="block min-w-48">{fila.detalle || '—'}</span>,
    },
    { clave: 'ip', titulo: 'IP', celda: (fila) => fila.ip ?? '—' },
    { clave: 'navegador', titulo: 'Navegador', celda: (fila) => fila.navegador },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Registro de accesos</h1>
          <p className="max-w-2xl text-muted-foreground">
            Ingresos, intentos fallidos, cierres de sesión, bloqueos y recuperaciones de acceso, con
            su IP y su navegador.
          </p>
        </div>
        {tienePermiso(usuario, 'auditoria.exportar') && (
          <BotonExportar
            href={enlaceDeListado('/api/exportaciones/accesos', busqueda, { pagina: null })}
            motivoDeshabilitado={motivoParaNoExportar(total)}
          />
        )}
      </div>

      <NavegacionDeAuditoria usuario={usuario} actual={RUTA} />

      <FiltrosDeListado
        etiquetaDeBusqueda="Usuario (nombre o correo)"
        filtros={[
          { clave: 'evento', etiqueta: 'Evento', opciones: opcionesDe(EVENTOS_DE_ACCESO) },
          { clave: 'desde', etiqueta: 'Desde', tipo: 'dia' },
          { clave: 'hasta', etiqueta: 'Hasta', tipo: 'dia' },
        ]}
      />

      <TablaPaginada
        titulo="Registro de accesos"
        ruta={RUTA}
        columnas={columnas}
        filas={filas}
        claveDeFila={(fila) => fila.id}
        total={total}
        parametros={parametros}
        busqueda={busqueda}
        vacio={{
          titulo: 'No hay accesos',
          descripcion: 'No hay accesos que coincidan con la búsqueda o los filtros.',
        }}
      />
    </div>
  );
}

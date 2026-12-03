import type { Metadata } from 'next';
import Link from 'next/link';

import { AvisoDeVerificacion } from '@/components/auditoria/aviso-de-verificacion';
import {
  RegistroDelEvento,
  ResultadoDelEvento,
  UsuarioDelEvento,
} from '@/components/auditoria/celdas';
import { NavegacionDeAuditoria } from '@/components/auditoria/navegacion-de-auditoria';
import { BotonExportar } from '@/components/comunes/boton-exportar';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import {
  ACCIONES_DE_LA_BITACORA,
  MODULOS_DE_LA_BITACORA,
  nombreDe,
  opcionesDe,
  RESULTADOS_DEL_EVENTO,
} from '@/lib/auditoria';
import { formatearFechaHora } from '@/lib/formato';
import {
  enlaceDeListado,
  leerParametrosDeListado,
  type ParametrosDeBusqueda,
} from '@/lib/listados';
import {
  LISTADO_DE_LA_BITACORA,
  listarEventos,
  ultimaVerificacionDeLaCadena,
  type FilaDeEvento,
} from '@/server/consultas/auditoria';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirPermisoEnPagina } from '@/server/sesion';
import { motivoParaNoExportar } from '@/server/servicios/exportaciones';

export const metadata: Metadata = { title: 'Bitácora de auditoría' };

const RUTA = '/auditoria/bitacora';

/**
 * Bitácora de auditoría (B.4, J.13): cada acción de la plataforma con su usuario, fecha y hora,
 * módulo, acción, registro y resultado. Arriba, el resultado de la última verificación de la cadena
 * de huellas. Los eventos no se editan ni se borran: la pantalla no tiene botones para eso.
 */
export default async function Bitacora({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('auditoria.ver_bitacora');
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_LA_BITACORA);
  const [{ filas, total }, verificacion] = await Promise.all([
    listarEventos(usuario, parametros),
    ultimaVerificacionDeLaCadena(usuario),
  ]);

  const columnas: ColumnaDeTabla<FilaDeEvento, 'fecha'>[] = [
    {
      clave: 'fecha',
      titulo: 'Fecha y hora',
      orden: 'fecha',
      celda: (fila) => (
        <span className="block min-w-36">
          <Link href={`${RUTA}/${fila.id}`} className="hover:underline">
            {formatearFechaHora(fila.fecha)}
          </Link>
          <span className="block text-xs text-muted-foreground">N.° {fila.id}</span>
        </span>
      ),
    },
    {
      clave: 'usuario',
      titulo: 'Usuario',
      celda: (fila) => <UsuarioDelEvento usuario={fila.usuario} />,
    },
    {
      clave: 'modulo',
      titulo: 'Módulo',
      celda: (fila) => nombreDe(MODULOS_DE_LA_BITACORA, fila.modulo),
    },
    {
      clave: 'accion',
      titulo: 'Acción',
      celda: (fila) => nombreDe(ACCIONES_DE_LA_BITACORA, fila.accion),
    },
    {
      clave: 'registro',
      titulo: 'Registro',
      celda: (fila) => <RegistroDelEvento registro={fila.registro} />,
    },
    {
      clave: 'resultado',
      titulo: 'Resultado',
      celda: (fila) => <ResultadoDelEvento resultado={fila.resultado} />,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Bitácora de auditoría</h1>
          <p className="max-w-2xl text-muted-foreground">
            Cada acción de la plataforma con su usuario, su fecha y hora y su resultado. Al abrir un
            evento se ven los valores anteriores y nuevos. Los eventos no se pueden modificar ni
            borrar.
          </p>
        </div>
        {tienePermiso(usuario, 'auditoria.exportar') && (
          <BotonExportar
            href={enlaceDeListado('/api/exportaciones/bitacora', busqueda, { pagina: null })}
            motivoDeshabilitado={motivoParaNoExportar(total)}
          />
        )}
      </div>

      <NavegacionDeAuditoria usuario={usuario} actual={RUTA} />
      <AvisoDeVerificacion verificacion={verificacion} />

      <FiltrosDeListado
        etiquetaDeBusqueda="Usuario (nombre o correo)"
        filtros={[
          { clave: 'modulo', etiqueta: 'Módulo', opciones: opcionesDe(MODULOS_DE_LA_BITACORA) },
          { clave: 'accion', etiqueta: 'Acción', opciones: opcionesDe(ACCIONES_DE_LA_BITACORA) },
          { clave: 'registro', etiqueta: 'Registro (código o identificador)', tipo: 'texto' },
          {
            clave: 'resultado',
            etiqueta: 'Resultado',
            opciones: opcionesDe(RESULTADOS_DEL_EVENTO),
          },
          { clave: 'desde', etiqueta: 'Desde', tipo: 'dia' },
          { clave: 'hasta', etiqueta: 'Hasta', tipo: 'dia' },
        ]}
      />

      <TablaPaginada
        titulo="Bitácora de auditoría"
        ruta={RUTA}
        columnas={columnas}
        filas={filas}
        claveDeFila={(fila) => fila.id}
        total={total}
        parametros={parametros}
        busqueda={busqueda}
        vacio={{
          titulo: 'No hay eventos',
          descripcion: 'No hay eventos que coincidan con la búsqueda o los filtros.',
        }}
      />
    </div>
  );
}

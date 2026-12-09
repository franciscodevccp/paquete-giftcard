import type { Metadata } from 'next';
import Link from 'next/link';

import { BotonExportar } from '@/components/comunes/boton-exportar';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { FormularioDeInforme } from '@/components/soporte/formulario-de-informe';
import { NavegacionDeSoporte } from '@/components/soporte/navegacion-de-soporte';
import { Button } from '@/components/ui/button';
import { formatearEntero, formatearFechaHora } from '@/lib/formato';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  ESTADOS_DE_AVISO,
  formatearDisponibilidad,
  formatearMinutos,
  nombreDelMes,
} from '@/lib/mantenciones';
import {
  aniosDeLosInformes,
  disponibilidadDelMesEnCurso,
  LISTADO_DE_INFORMES,
  listarInformes,
  mantencionesProgramadas,
  type FilaDeInforme,
} from '@/server/consultas/mantenciones';
import { esDeSoporte } from '@/server/consultas/tickets';
import { META_DE_DISPONIBILIDAD } from '@/server/disponibilidad';
import { tieneAlcanceNacional } from '@/server/permisos/verificar';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Disponibilidad del servicio' };

const RUTA = '/soporte/disponibilidad';

/** «Cumple», «No cumple» o «Sin medición», con texto y color. */
function Resultado({ cumpleMeta }: { cumpleMeta: boolean | null }) {
  if (cumpleMeta === null) return <EtiquetaEstado etiqueta="Sin medición" tono="neutro" />;
  return cumpleMeta ? (
    <EtiquetaEstado etiqueta="Cumple la meta" tono="exito" />
  ) : (
    <EtiquetaEstado etiqueta="No cumple la meta" tono="peligro" />
  );
}

const COLUMNAS_DE_INFORMES: ColumnaDeTabla<FilaDeInforme, 'mes'>[] = [
  {
    clave: 'mes',
    titulo: 'Mes',
    orden: 'mes',
    celda: (fila) => <span className="whitespace-nowrap">{nombreDelMes(fila)}</span>,
  },
  {
    clave: 'disponibilidad',
    titulo: 'Disponibilidad',
    celda: (fila) => formatearDisponibilidad(fila.porcentajeCentesimas),
  },
  {
    clave: 'resultado',
    titulo: 'Resultado',
    celda: (fila) => <Resultado cumpleMeta={fila.cumpleMeta} />,
  },
  {
    clave: 'caida',
    titulo: 'Sin respuesta',
    celda: (fila) => formatearMinutos(fila.minutosCaida),
  },
  {
    clave: 'mantencion',
    titulo: 'En mantención',
    celda: (fila) => formatearMinutos(fila.minutosMantencion),
  },
  {
    clave: 'generado',
    titulo: 'Generado',
    celda: (fila) => (
      <span className="block min-w-40 whitespace-normal">
        {formatearFechaHora(fila.generadoEn)}, por {fila.generadoPor ?? 'la plataforma'}
      </span>
    ),
  },
  {
    clave: 'pdf',
    titulo: 'Informe',
    celda: (fila) => (
      <BotonExportar
        href={`/api/disponibilidad/${fila.id}`}
        motivoDeshabilitado={null}
        texto="Descargar PDF"
        textoEnCurso="Descargando…"
        mensajeDeExito={`Se descargó el informe de ${nombreDelMes(fila).toLowerCase()}.`}
      />
    ),
  },
];

/**
 * Disponibilidad del servicio (K.14, K.15): la del mes en curso hasta ahora, las mantenciones
 * programadas y en curso, y los informes mensuales para descargar. La ve todo usuario con
 * `soporte.crear_ticket`; soporte con `soporte.publicar_avisos` nacional genera además el informe
 * de un mes que no lo tenga.
 */
export default async function DisponibilidadDelServicio({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('soporte.crear_ticket');
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_INFORMES);
  const [mesEnCurso, mantenciones, informes, anios] = await Promise.all([
    disponibilidadDelMesEnCurso(usuario),
    mantencionesProgramadas(usuario),
    listarInformes(usuario, parametros),
    aniosDeLosInformes(usuario),
  ]);
  const administraAvisos = tieneAlcanceNacional(usuario, 'soporte.publicar_avisos');

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Disponibilidad del servicio</h1>
        <p className="max-w-3xl text-muted-foreground">
          La plataforma debe estar disponible el {META_DE_DISPONIBILIDAD} % del tiempo cada mes, sin
          contar las mantenciones avisadas y autorizadas. Un monitor externo la consulta cada
          minuto.
        </p>
      </div>

      <NavegacionDeSoporte actual={RUTA} deSoporte={esDeSoporte(usuario)} />

      {mesEnCurso && (
        <section
          aria-labelledby="mes-en-curso"
          className="max-w-3xl space-y-3 rounded-lg border p-4"
        >
          <h2 id="mes-en-curso" className="font-semibold">
            Mes en curso: {nombreDelMes(mesEnCurso.mes)}
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-3xl font-semibold tabular-nums">
              {formatearDisponibilidad(mesEnCurso.disponibilidad.centesimas)}
            </p>
            <Resultado cumpleMeta={mesEnCurso.disponibilidad.cumpleMeta} />
          </div>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
            <dt className="text-muted-foreground">Meta mensual</dt>
            <dd>{META_DE_DISPONIBILIDAD} %</dd>
            <dt className="text-muted-foreground">Medido desde</dt>
            <dd>
              {mesEnCurso.disponibilidad.medidoDesde
                ? formatearFechaHora(mesEnCurso.disponibilidad.medidoDesde)
                : 'Sin medición: el monitor no ha recibido respuesta este mes'}
            </dd>
            <dt className="text-muted-foreground">Minutos medidos</dt>
            <dd>{formatearEntero(mesEnCurso.disponibilidad.minutosMedidos)}</dd>
            <dt className="text-muted-foreground">En mantención avisada y autorizada</dt>
            <dd>{formatearMinutos(mesEnCurso.disponibilidad.minutosEnMantencion)}</dd>
            <dt className="text-muted-foreground">Sin respuesta</dt>
            <dd>{formatearMinutos(mesEnCurso.disponibilidad.minutosSinRespuesta)}</dd>
            <dt className="text-muted-foreground">Última respuesta al monitor</dt>
            <dd>
              {mesEnCurso.ultimaRespuesta
                ? formatearFechaHora(mesEnCurso.ultimaRespuesta)
                : 'Sin respuestas este mes'}
            </dd>
          </dl>
        </section>
      )}

      <section aria-labelledby="mantenciones-programadas" className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="mantenciones-programadas" className="text-lg font-semibold">
            Mantenciones programadas
          </h2>
          {administraAvisos && (
            <Button asChild variant="outline">
              <Link href="/administracion/avisos">Avisos de mantención</Link>
            </Button>
          )}
        </div>
        {mantenciones.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No hay mantenciones programadas ni en curso.
          </p>
        ) : (
          <ul className="max-w-3xl divide-y rounded-lg border">
            {mantenciones.map((mantencion) => (
              <li key={mantencion.id} className="space-y-1 p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium [overflow-wrap:anywhere]">{mantencion.titulo}</span>
                  <EtiquetaEstado {...ESTADOS_DE_AVISO[mantencion.estado]} />
                  {!mantencion.autorizada && (
                    <EtiquetaEstado etiqueta="Sin autorización" tono="neutro" />
                  )}
                </div>
                <p className="text-muted-foreground">
                  Del {formatearFechaHora(mantencion.inicio)} al{' '}
                  {formatearFechaHora(mantencion.fin)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="informes-mensuales" className="space-y-3">
        <h2 id="informes-mensuales" className="text-lg font-semibold">
          Informes mensuales
        </h2>
        <p className="max-w-3xl text-sm text-muted-foreground">
          La plataforma genera el informe de cada mes el día 1 del mes siguiente, con la
          disponibilidad, los lapsos sin respuesta y las mantenciones avisadas y autorizadas.
        </p>
        {administraAvisos && <FormularioDeInforme />}
        <FiltrosDeListado
          conBusqueda={false}
          filtros={[
            {
              clave: 'anio',
              etiqueta: 'Año',
              opciones: anios.map((anio) => ({ valor: String(anio), etiqueta: String(anio) })),
            },
            {
              clave: 'resultado',
              etiqueta: 'Resultado',
              opciones: [
                { valor: 'CUMPLE', etiqueta: 'Cumple la meta' },
                { valor: 'NO_CUMPLE', etiqueta: 'No cumple la meta' },
                { valor: 'SIN_MEDICION', etiqueta: 'Sin medición' },
              ],
            },
          ]}
        />
        <TablaPaginada
          titulo="Informes mensuales"
          ruta={RUTA}
          columnas={COLUMNAS_DE_INFORMES}
          filas={informes.filas}
          claveDeFila={(fila) => fila.id}
          total={informes.total}
          parametros={parametros}
          busqueda={busqueda}
          vacio={{
            titulo: 'No hay informes',
            descripcion:
              'No hay informes que coincidan con los filtros. El informe de cada mes se genera el día 1 del mes siguiente.',
          }}
        />
      </section>
    </div>
  );
}

import Link from 'next/link';

import { ContadoresDeAlertas } from '@/components/alertas/contadores-de-alertas';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { NavegacionDeSecciones } from '@/components/comunes/navegacion-de-secciones';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { formatearEntero, formatearFechaHora } from '@/lib/formato';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  contadoresDeAlertas,
  LISTADO_DE_ALERTAS,
  listarAlertas,
  opcionesDelCentroDeAlertas,
  type FilaDeAlerta,
  type OrdenDeAlertas,
} from '@/server/consultas/alertas';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';

const RUTA = '/alertas';
const RUTA_DE_RESUELTAS = '/alertas/resueltas';

function columnas(resueltas: boolean): ColumnaDeTabla<FilaDeAlerta, OrdenDeAlertas>[] {
  return [
    {
      clave: 'alerta',
      titulo: 'Alerta',
      celda: (fila) => (
        <span className="block max-w-72 min-w-44 whitespace-normal [overflow-wrap:anywhere]">
          <Link href={fila.enlace} className="font-medium hover:underline">
            {fila.titulo}
          </Link>
          <span className="block text-xs text-muted-foreground">{fila.detalle}</span>
        </span>
      ),
    },
    {
      clave: 'severidad',
      titulo: 'Severidad',
      orden: 'severidad',
      celda: (fila) => (
        <EtiquetaEstado etiqueta={fila.severidad.etiqueta} tono={fila.severidad.tono} />
      ),
    },
    { clave: 'tipo', titulo: 'Tipo', celda: (fila) => fila.tipo },
    {
      clave: 'unidad',
      titulo: 'Unidad',
      celda: (fila) => (
        <span className="block max-w-56 min-w-36 whitespace-normal">{fila.unidad}</span>
      ),
    },
    {
      clave: 'responsable',
      titulo: 'Responsable',
      celda: (fila) =>
        fila.responsable ? (
          <span className="block max-w-48 min-w-32 whitespace-normal">{fila.responsable}</span>
        ) : (
          <span className="text-muted-foreground">Sin responsable</span>
        ),
    },
    {
      clave: 'generada',
      titulo: 'Generada',
      orden: 'generada',
      celda: (fila) => formatearFechaHora(fila.generadaEn),
    },
    resueltas
      ? {
          clave: 'resuelta',
          titulo: 'Resuelta',
          celda: (fila) => (fila.resueltaEn ? formatearFechaHora(fila.resueltaEn) : ''),
        }
      : {
          clave: 'aviso',
          titulo: 'Último aviso',
          celda: (fila) => formatearFechaHora(fila.ultimoAvisoEn),
        },
  ];
}

/**
 * Centro de alertas (T7.2: F.6, F.7, I.1 a I.4; RN-96): las alertas de las unidades a cargo del
 * usuario, activas o resueltas, con búsqueda, filtros por tipo, unidad y antigüedad, orden y
 * paginación en el servidor. Las activas se cuentan además por tipo. Cada alerta enlaza a su
 * registro. Nadie las cierra a mano: se resuelven solas (RN-92).
 */
export async function CentroDeAlertas({
  usuario,
  resueltas,
  busqueda,
}: {
  usuario: ContextoDeUsuario;
  resueltas: boolean;
  busqueda: ParametrosDeBusqueda;
}) {
  const ruta = resueltas ? RUTA_DE_RESUELTAS : RUTA;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_ALERTAS);
  const [{ filas, total }, opciones, contadores] = await Promise.all([
    listarAlertas(usuario, resueltas ? 'RESUELTA' : 'ACTIVA', parametros),
    opcionesDelCentroDeAlertas(usuario),
    resueltas ? Promise.resolve([]) : contadoresDeAlertas(usuario),
  ]);
  const filtrado = Boolean(parametros.busqueda) || Object.keys(parametros.filtros).length > 0;
  const activas = contadores.reduce((suma, contador) => suma + contador.total, 0);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Alertas</h1>
        <p className="max-w-2xl text-muted-foreground">
          La plataforma revisa cada hora las rendiciones, los plazos y las tarjetas de las unidades
          a su cargo, y genera una alerta cuando algo necesita atención. Una alerta se resuelve sola
          cuando su causa se corrige.
        </p>
      </div>

      <NavegacionDeSecciones
        etiqueta="Alertas activas y resueltas"
        secciones={[
          { titulo: 'Activas', href: RUTA },
          { titulo: 'Resueltas', href: RUTA_DE_RESUELTAS },
        ]}
        actual={ruta}
      />

      {!resueltas && (
        <section aria-labelledby="alertas-por-tipo" className="space-y-3">
          <h2 id="alertas-por-tipo" className="text-lg font-semibold">
            Alertas activas por tipo: {formatearEntero(activas)}
          </h2>
          <ContadoresDeAlertas contadores={contadores} />
        </section>
      )}

      <FiltrosDeListado
        etiquetaDeBusqueda="Buscar por tarjeta o título"
        filtros={[
          { clave: 'tipo', etiqueta: 'Tipo', opciones: opciones.tipos },
          { clave: 'unidad', etiqueta: 'Unidad', opciones: opciones.unidades },
          { clave: 'antiguedad', etiqueta: 'Antigüedad', opciones: opciones.antiguedades },
        ]}
      />

      <TablaPaginada
        titulo={resueltas ? 'Alertas resueltas' : 'Alertas activas'}
        ruta={ruta}
        columnas={columnas(resueltas)}
        filas={filas}
        claveDeFila={(fila) => fila.id}
        total={total}
        parametros={parametros}
        busqueda={busqueda}
        vacio={
          filtrado
            ? {
                titulo: 'No hay alertas con estos filtros',
                descripcion: 'Revise la búsqueda o quite algún filtro.',
              }
            : resueltas
              ? {
                  titulo: 'No hay alertas resueltas',
                  descripcion:
                    'Aquí quedan las alertas cuya causa se corrigió, con la fecha en que se resolvieron.',
                }
              : {
                  titulo: 'No hay alertas activas',
                  descripcion:
                    'Las unidades a su cargo no tienen rendiciones, plazos ni tarjetas que necesiten atención.',
                }
        }
      />
    </div>
  );
}

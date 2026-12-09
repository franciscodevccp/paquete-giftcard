import type { Metadata } from 'next';

import { FormularioDeAlertaDePrueba } from '@/components/alertas/formulario-de-alerta-de-prueba';
import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { ESTADOS_DE_CORREO, PLANTILLAS_DE_CORREO } from '@/lib/alertas';
import { formatearEntero, formatearFechaHora } from '@/lib/formato';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  LISTADO_DE_CORREOS,
  limitesDeLaBandeja,
  listarCorreos,
  type FilaDeCorreo,
} from '@/server/consultas/correos';
import { exigirPermisoNacionalEnPagina, exigirSesion } from '@/server/sesion';

export const metadata: Metadata = { title: 'Correos enviados' };

const RUTA = '/administracion/correos';

const COLUMNAS: ColumnaDeTabla<FilaDeCorreo, 'creado' | 'destinatario'>[] = [
  {
    clave: 'destinatario',
    titulo: 'Destinatario',
    orden: 'destinatario',
    celda: (fila) => (
      <span className="block max-w-64 min-w-40 font-medium whitespace-normal [overflow-wrap:anywhere]">
        {fila.destinatario}
      </span>
    ),
  },
  {
    clave: 'asunto',
    titulo: 'Asunto',
    celda: (fila) => (
      <span className="block max-w-96 min-w-48 whitespace-normal [overflow-wrap:anywhere]">
        {fila.asunto}
        <span className="block text-xs text-muted-foreground">
          {PLANTILLAS_DE_CORREO[fila.plantilla]}
        </span>
      </span>
    ),
  },
  {
    clave: 'estado',
    titulo: 'Estado',
    celda: (fila) => (
      <span className="block max-w-72 min-w-32 space-y-1 whitespace-normal">
        <EtiquetaEstado
          etiqueta={ESTADOS_DE_CORREO[fila.estado].etiqueta}
          tono={ESTADOS_DE_CORREO[fila.estado].tono}
        />
        {fila.error && fila.estado !== 'ENVIADO' && (
          <span className="block text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {fila.error}
          </span>
        )}
      </span>
    ),
  },
  {
    clave: 'creado',
    titulo: 'Fecha',
    orden: 'creado',
    celda: (fila) => (
      <span className="block whitespace-nowrap">
        {formatearFechaHora(fila.creadoEn)}
        {fila.enviadoEn && (
          <span className="block text-xs text-muted-foreground">
            Enviado: {formatearFechaHora(fila.enviadoEn)}
          </span>
        )}
      </span>
    ),
  },
  {
    clave: 'intentos',
    titulo: 'Intentos',
    celda: (fila) => formatearEntero(fila.intentos),
  },
];

/**
 * Correos enviados (O.14, T7.3; docs/06-modulos-y-pantallas.md, módulo 13): la bandeja de salida de
 * la plataforma, con el destinatario, el asunto, el estado y la fecha de cada correo, y «Enviar
 * alerta de prueba a mi correo». Vale para toda la institución: exige `admin.correos` nacional. En la
 * DEMO muestra sus límites.
 */
export default async function CorreosEnviados({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoNacionalEnPagina('admin.correos');
  const sesion = await exigirSesion();
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_CORREOS);
  const [{ filas, total }, limites] = await Promise.all([
    listarCorreos(usuario, parametros),
    limitesDeLaBandeja(usuario),
  ]);
  const filtrado = Boolean(parametros.busqueda) || Object.keys(parametros.filtros).length > 0;

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/administracion">Administración</EnlaceDeRegreso>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Correos enviados</h1>
        <p className="max-w-2xl text-muted-foreground">
          La bandeja de salida de la plataforma: las alertas por correo, los resúmenes diarios, las
          alertas de prueba y la recuperación de acceso, con su estado. Un correo que falla por una
          causa pasajera se reintenta solo.
        </p>
      </div>

      {limites && (
        <section
          aria-labelledby="limites-de-la-demo"
          className="max-w-2xl space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-800 dark:bg-amber-950"
        >
          <h2 id="limites-de-la-demo" className="font-semibold">
            Límites de la DEMO
          </h2>
          <p>
            {limites.dominiosPermitidos.length === 0
              ? 'No hay dominios permitidos: la DEMO no envía correos.'
              : `Solo se envían correos a los dominios ${limites.dominiosPermitidos.join(', ')}.`}{' '}
            Hasta {formatearEntero(limites.topeDiario)} correos por día; hoy van{' '}
            {formatearEntero(limites.enviadosHoy)}. Un correo fuera de estos límites no se envía y
            queda registrado como «Bloqueado en la DEMO».
          </p>
        </section>
      )}

      <section aria-labelledby="alerta-de-prueba" className="space-y-2">
        <h2 id="alerta-de-prueba" className="text-lg font-semibold">
          Enviar alerta de prueba
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Envía una alerta de prueba, sin datos reales, para comprobar que los correos de alerta
          llegan a una casilla.
        </p>
        <FormularioDeAlertaDePrueba correo={sesion.usuario.correo} />
      </section>

      <section aria-labelledby="bandeja-de-salida" className="space-y-4">
        <h2 id="bandeja-de-salida" className="text-lg font-semibold">
          Bandeja de salida
        </h2>
        <FiltrosDeListado
          etiquetaDeBusqueda="Buscar por destinatario o asunto"
          filtros={[
            {
              clave: 'estado',
              etiqueta: 'Estado',
              opciones: Object.entries(ESTADOS_DE_CORREO).map(([valor, { etiqueta }]) => ({
                valor,
                etiqueta,
              })),
            },
            {
              clave: 'plantilla',
              etiqueta: 'Tipo de correo',
              opciones: Object.entries(PLANTILLAS_DE_CORREO).map(([valor, etiqueta]) => ({
                valor,
                etiqueta,
              })),
            },
          ]}
        />
        <TablaPaginada
          titulo="Bandeja de salida"
          ruta={RUTA}
          columnas={COLUMNAS}
          filas={filas}
          claveDeFila={(fila) => fila.id}
          total={total}
          parametros={parametros}
          busqueda={busqueda}
          vacio={
            filtrado
              ? {
                  titulo: 'No hay correos con estos filtros',
                  descripcion: 'Revise la búsqueda o quite algún filtro.',
                }
              : {
                  titulo: 'Todavía no hay correos',
                  descripcion:
                    'Aquí aparece cada correo que envía la plataforma, con su estado. Pruebe con «Enviar alerta de prueba a mi correo».',
                }
          }
        />
      </section>
    </div>
  );
}

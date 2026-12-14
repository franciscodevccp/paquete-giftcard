import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { NavegacionDeSecciones, type Seccion } from '@/components/comunes/navegacion-de-secciones';
import { formatearFechaCalendario, formatearMonto } from '@/lib/formato';
import type { FichaDeTarjeta } from '@/server/consultas/tarjetas';
import { tienePermiso } from '@/server/permisos/verificar';
import { obtenerContextoDeUsuario } from '@/server/sesion';

import { AccionesDeTarjeta } from './acciones-de-tarjeta';

/**
 * Pestañas de la ficha de la tarjeta (docs/06-modulos-y-pantallas.md, `/tarjetas/[id]`). «Gastos»
 * (E.7, T4.5), a quien tiene `rendiciones.ver`, y «Documentos» (T8.1), a quien tiene `documentos.ver`.
 */
function seccionesDeLaTarjeta(
  id: string,
  { conGastos, conDocumentos }: { conGastos: boolean; conDocumentos: boolean },
): Seccion[] {
  return [
    { titulo: 'Resumen', href: `/tarjetas/${id}` },
    { titulo: 'Trazabilidad', href: `/tarjetas/${id}/trazabilidad` },
    { titulo: 'Historial de movimientos', href: `/tarjetas/${id}/movimientos` },
    { titulo: 'Cadena de custodia', href: `/tarjetas/${id}/custodia` },
    ...(conGastos ? [{ titulo: 'Gastos', href: `/tarjetas/${id}/gastos` }] : []),
    ...(conDocumentos ? [{ titulo: 'Documentos', href: `/tarjetas/${id}/documentos` }] : []),
    { titulo: 'Historial', href: `/tarjetas/${id}/historial` },
  ];
}

/**
 * Encabezado de la ficha de una tarjeta (A.2, C.5, C.8, C.9, D.3): identificador, estado y subestado,
 * monto asignado, saldo disponible, unidad que la custodia, la persona a cargo desde la entrega y
 * vencimiento, con las acciones que cambian la tarjeta y las pestañas de la ficha.
 */
export async function EncabezadoDeTarjeta({
  ficha,
  actual,
}: {
  ficha: FichaDeTarjeta;
  /** Ruta de la pestaña que se está viendo. */
  actual: string;
}) {
  const usuario = await obtenerContextoDeUsuario();
  const conGastos = usuario !== null && tienePermiso(usuario, 'rendiciones.ver');
  const conDocumentos = usuario !== null && tienePermiso(usuario, 'documentos.ver');
  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/tarjetas">Volver a Tarjetas</EnlaceDeRegreso>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold break-all">{ficha.identificador}</h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <EtiquetaEstado etiqueta={ficha.estado.etiqueta} tono={ficha.estado.tono} />
            {ficha.subestado && (
              <span className="text-sm text-muted-foreground">
                Subestado: <span className="text-foreground">{ficha.subestado.nombre}</span>
              </span>
            )}
          </div>
        </div>
        {/* La versión en la clave rehace los diálogos después de cada cambio, con la versión nueva. */}
        <AccionesDeTarjeta
          key={ficha.version}
          tarjeta={{ id: ficha.id, identificador: ficha.identificador, version: ficha.version }}
          subestadoActual={ficha.subestado?.id ?? null}
          acciones={ficha.acciones}
        />
      </div>

      <dl className="grid max-w-xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-muted-foreground">Monto asignado</dt>
        <dd>{formatearMonto(ficha.montoInicial)}</dd>
        <dt className="text-muted-foreground">Saldo disponible</dt>
        <dd>{formatearMonto(ficha.saldoDisponible)}</dd>
        <dt className="text-muted-foreground">Unidad que custodia</dt>
        <dd className="min-w-0 [overflow-wrap:anywhere]">
          {ficha.unidad.codigo} · {ficha.unidad.nombre}
        </dd>
        {ficha.aCargoDe && (
          <>
            <dt className="text-muted-foreground">A cargo de</dt>
            <dd className="min-w-0 [overflow-wrap:anywhere]">{ficha.aCargoDe}</dd>
          </>
        )}
        <dt className="text-muted-foreground">Fecha de vencimiento</dt>
        <dd>{ficha.fechaVencimiento ? formatearFechaCalendario(ficha.fechaVencimiento) : '—'}</dd>
      </dl>

      <NavegacionDeSecciones
        etiqueta="Secciones de la ficha"
        secciones={seccionesDeLaTarjeta(ficha.id, { conGastos, conDocumentos })}
        actual={actual}
      />
    </div>
  );
}

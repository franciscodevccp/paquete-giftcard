import type { Metadata } from 'next';
import Link from 'next/link';
import { forbidden, notFound } from 'next/navigation';

import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { CargaDeRespaldos } from '@/components/rendiciones/carga-de-respaldos';
import { CodigoQr } from '@/components/rendiciones/codigo-qr';
import { EncabezadoDeRendicion } from '@/components/rendiciones/encabezado-de-rendicion';
import { TablaDeRespaldos } from '@/components/rendiciones/tabla-de-respaldos';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import { LISTADO_DE_RESPALDOS, obtenerDocumentosDeLaRendicion } from '@/server/consultas/respaldos';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Documentos de la rendición' };

/**
 * Pestaña «Documentos» de la rendición (E.4, E.6, O.5): todos sus respaldos, los generales y los de
 * cada gasto, con vista previa, búsqueda por nombre, orden y paginación. Mientras está en borrador,
 * quien rinde adjunta aquí los respaldos generales; los de un gasto, en la página del gasto. Exige
 * `rendiciones.ver` y `documentos.ver`. «Buscar en el repositorio» abre `/documentos` filtrado por su
 * folio (T8.1).
 */
export default async function DocumentosDeLaRendicion({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('rendiciones.ver');
  if (!tienePermiso(usuario, 'documentos.ver')) forbidden();
  const { id } = await params;
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_RESPALDOS);
  const datos = await obtenerDocumentosDeLaRendicion(usuario, id, parametros);
  if (!datos) notFound();
  const { rendicion, respaldos, carga } = datos;
  const ruta = `/rendiciones/${rendicion.id}/documentos`;

  return (
    <div className="space-y-6">
      <EncabezadoDeRendicion rendicion={rendicion} actual={ruta} conDocumentos />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <p className="max-w-2xl text-muted-foreground">
          Respaldos de la rendición y de sus gastos. Los de cada gasto se adjuntan en su página,
          desde la pestaña «Gastos».
        </p>
        {respaldos && (
          <Link
            href={`/documentos?rendicion=${encodeURIComponent(rendicion.folio)}`}
            className="text-sm whitespace-nowrap hover:underline"
          >
            Buscar en el repositorio
          </Link>
        )}
      </div>

      {carga && (
        <section aria-labelledby="adjuntar-respaldos" className="max-w-3xl space-y-3">
          <h2 id="adjuntar-respaldos" className="text-lg font-semibold">
            Adjuntar respaldos de la rendición
          </h2>
          <CargaDeRespaldos
            carga={carga}
            codigoQr={
              <CodigoQr
                texto={carga.direccionEnElTelefono}
                etiqueta="Código QR para abrir esta rendición en el teléfono"
              />
            }
          />
        </section>
      )}

      {respaldos ? (
        <section aria-labelledby="respaldos-de-la-rendicion" className="space-y-3">
          <h2 id="respaldos-de-la-rendicion" className="text-lg font-semibold">
            Respaldos
          </h2>
          <FiltrosDeListado etiquetaDeBusqueda="Buscar por nombre del archivo" />
          <TablaDeRespaldos
            rendicionId={rendicion.id}
            ruta={ruta}
            respaldos={respaldos}
            parametros={parametros}
            busqueda={busqueda}
            conGasto
            vacio={
              parametros.busqueda
                ? {
                    titulo: 'Ningún respaldo coincide con la búsqueda',
                    descripcion: 'Pruebe con otra parte del nombre del archivo.',
                  }
                : {
                    titulo: 'La rendición no tiene respaldos',
                    descripcion: carga
                      ? 'Adjunte aquí los respaldos generales, y los de cada gasto en su página.'
                      : 'Quien rinde todavía no adjunta respaldos.',
                  }
            }
          />
        </section>
      ) : (
        <p className="max-w-2xl text-sm text-muted-foreground">
          Su permiso para ver documentos no alcanza a la unidad de esta rendición.
        </p>
      )}
    </div>
  );
}

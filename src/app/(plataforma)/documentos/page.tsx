import type { Metadata } from 'next';
import Link from 'next/link';

import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaDeDocumentos } from '@/components/documentos/tabla-de-documentos';
import { Button } from '@/components/ui/button';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  LISTADO_DE_DOCUMENTOS,
  listarDocumentos,
  opcionesDelRepositorio,
} from '@/server/consultas/repositorio-de-documentos';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Documentos' };

const RUTA = '/documentos';

/**
 * Repositorio de documentos (I.5, I.6, I.7): la consulta histórica de los documentos del alcance
 * del usuario, de cualquier fecha, con búsqueda, filtros en la URL (también por tarjeta y por
 * rendición), orden y paginación en el servidor, y la vista previa y la descarga de cada uno.
 */
export default async function RepositorioDeDocumentos({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('documentos.ver');
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_DOCUMENTOS);
  const [{ filas, total }, opciones] = await Promise.all([
    listarDocumentos(usuario, parametros),
    opcionesDelRepositorio(usuario),
  ]);
  const filtrado = Boolean(parametros.busqueda) || Object.keys(parametros.filtros).length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Documentos</h1>
          <p className="max-w-2xl text-muted-foreground">
            Consulta histórica de los documentos de las unidades a su cargo: respaldos de las
            rendiciones y de las tarjetas, comprobantes, actas y archivos de carga, cada uno con su
            huella SHA-256. Filtre por período, tipo, unidad, tarjeta o rendición para encontrar
            documentos de cualquier fecha.
          </p>
        </div>
        <Button asChild variant="outline" className="min-h-11 sm:min-h-9">
          <Link href="/documentos/verificar">Verificar documento</Link>
        </Button>
      </div>

      <FiltrosDeListado
        etiquetaDeBusqueda="Buscar por nombre o código de verificación"
        filtros={[
          { clave: 'tipo', etiqueta: 'Tipo de documento', opciones: opciones.tipos },
          { clave: 'unidad', etiqueta: 'Unidad', opciones: opciones.unidades },
          { clave: 'tarjeta', etiqueta: 'Tarjeta (identificador)', tipo: 'texto' },
          { clave: 'rendicion', etiqueta: 'Rendición (folio)', tipo: 'texto' },
          { clave: 'desde', etiqueta: 'Desde', tipo: 'dia' },
          { clave: 'hasta', etiqueta: 'Hasta', tipo: 'dia' },
        ]}
      />

      <TablaDeDocumentos
        titulo="Documentos"
        ruta={RUTA}
        filas={filas}
        total={total}
        parametros={parametros}
        busqueda={busqueda}
        vacio={
          filtrado
            ? {
                titulo: 'No hay documentos con estos filtros',
                descripcion: 'Revise la búsqueda o quite algún filtro.',
              }
            : {
                titulo: 'No hay documentos',
                descripcion:
                  'Las unidades a su cargo todavía no tienen documentos. Aparecen aquí los respaldos de las rendiciones y de las tarjetas, los comprobantes y actas que genera la plataforma y los archivos de las cargas masivas.',
              }
        }
      />
    </div>
  );
}

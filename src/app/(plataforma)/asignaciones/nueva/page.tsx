import type { Metadata } from 'next';
import Link from 'next/link';

import {
  ConfirmacionDeLaAsignacion,
  ContinuarConLosDatos,
  DatosDeLaAsignacion,
  PasosDeLaAsignacion,
  PreseleccionDeTarjeta,
} from '@/components/asignaciones/asistente-de-asignacion';
import {
  CasillaDeTarjeta,
  SeleccionarPagina,
} from '@/components/asignaciones/seleccion-de-tarjetas';
import { SelectorDeOrigen } from '@/components/asignaciones/selector-de-origen';
import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EstadoVacio } from '@/components/comunes/estado-vacio';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { Button } from '@/components/ui/button';
import { pasoDeLaUrl } from '@/lib/asignaciones';
import { formatearFechaCalendario, formatearMonto } from '@/lib/formato';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  datosParaAsignar,
  LISTADO_DE_TARJETAS_PARA_ASIGNAR,
  origenesParaAsignar,
  tarjetasParaAsignar,
  type ParametrosDeTarjetasParaAsignar,
  type TarjetaParaAsignar,
} from '@/server/consultas/asignaciones';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Nueva asignación' };

const RUTA = '/asignaciones/nueva';

const SIN_DATO = <span className="text-muted-foreground">—</span>;

function columnas(origenId: string): ColumnaDeTabla<TarjetaParaAsignar, 'identificador'>[] {
  return [
    {
      clave: 'identificador',
      titulo: 'Identificador',
      orden: 'identificador',
      celda: ({ id, identificador, montoInicial }) => (
        <CasillaDeTarjeta origenId={origenId} tarjeta={{ id, identificador, montoInicial }} />
      ),
    },
    {
      clave: 'monto',
      titulo: 'Monto asignado',
      alineacion: 'derecha',
      celda: (fila) => formatearMonto(fila.montoInicial),
    },
    {
      clave: 'vencimiento',
      titulo: 'Vencimiento',
      celda: (fila) =>
        fila.fechaVencimiento ? formatearFechaCalendario(fila.fechaVencimiento) : SIN_DATO,
    },
    {
      clave: 'lote',
      titulo: 'Lote de carga',
      celda: (fila) =>
        fila.lote ? (
          <span className="block max-w-56 min-w-32 break-words whitespace-normal">{fila.lote}</span>
        ) : (
          SIN_DATO
        ),
    },
  ];
}

function primerValor(valor: string | string[] | undefined): string | undefined {
  return Array.isArray(valor) ? valor[0] : valor;
}

/** Paso 1: la unidad de origen y sus tarjetas Disponibles y sin vencer (RN-02, RN-27). */
async function PasoDeLasTarjetas({
  usuario,
  parametros,
  busqueda,
}: {
  usuario: ContextoDeUsuario;
  parametros: ParametrosDeTarjetasParaAsignar;
  busqueda: ParametrosDeBusqueda;
}) {
  const [origenes, datos] = await Promise.all([
    origenesParaAsignar(usuario),
    tarjetasParaAsignar(usuario, parametros, primerValor(busqueda.tarjeta)),
  ]);
  if (origenes.length === 0 && !datos) {
    return (
      <EstadoVacio
        titulo="No hay tarjetas disponibles para asignar"
        descripcion="Las unidades a su cargo no custodian tarjetas disponibles y sin vencer."
      />
    );
  }
  // La tarjeta que llega desde su ficha se marca una vez: los enlaces de la lista no la repiten.
  const enlaces: ParametrosDeBusqueda = { ...busqueda, tarjeta: undefined };
  const filtrado = Boolean(parametros.busqueda) || Boolean(parametros.filtros.lote);

  return (
    <>
      <section aria-labelledby="paso-origen" className="space-y-4">
        <h2 id="paso-origen" className="text-lg font-semibold">
          Unidad de origen
        </h2>
        <SelectorDeOrigen
          opciones={origenes}
          descripcion="La unidad que custodia las tarjetas. Se ofrecen las unidades a su cargo con tarjetas disponibles y sin vencer."
        />
        {parametros.filtros.origen && !datos && (
          <p role="alert" className="text-sm text-destructive">
            No encontramos esa unidad entre las suyas. Elija una unidad de la lista.
          </p>
        )}
      </section>

      {datos && (
        <>
          {datos.preseleccion && (
            <PreseleccionDeTarjeta origenId={datos.origen.valor} tarjeta={datos.preseleccion} />
          )}
          <section aria-labelledby="paso-tarjetas" className="space-y-4">
            <div className="space-y-1">
              <h2 id="paso-tarjetas" className="text-lg font-semibold">
                Tarjetas disponibles
              </h2>
              <p className="max-w-2xl text-sm text-muted-foreground">
                Marque las tarjetas que se asignan. Solo aparecen las disponibles y sin vencer. Lo
                marcado se conserva al cambiar de página, de búsqueda o de lote.
              </p>
            </div>
            <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
              <FiltrosDeListado
                etiquetaDeBusqueda="Buscar por identificador"
                filtros={[{ clave: 'lote', etiqueta: 'Lote de carga', opciones: datos.lotes }]}
              />
              <SeleccionarPagina
                origenId={datos.origen.valor}
                tarjetas={datos.filas.map(({ id, identificador, montoInicial }) => ({
                  id,
                  identificador,
                  montoInicial,
                }))}
              />
            </div>
            <TablaPaginada
              titulo="Tarjetas disponibles"
              ruta={RUTA}
              columnas={columnas(datos.origen.valor)}
              filas={datos.filas}
              claveDeFila={(fila) => fila.id}
              total={datos.total}
              parametros={parametros}
              busqueda={enlaces}
              vacio={
                filtrado
                  ? {
                      titulo: 'No hay tarjetas para asignar con estos filtros',
                      descripcion: 'Revise la búsqueda o quite el lote.',
                    }
                  : {
                      titulo: 'No hay tarjetas para asignar',
                      descripcion:
                        'La unidad de origen no custodia tarjetas disponibles y sin vencer.',
                    }
              }
            />
          </section>
          <ContinuarConLosDatos
            origen={{ valor: datos.origen.valor, etiqueta: datos.origen.etiqueta }}
          />
        </>
      )}
    </>
  );
}

/** Pasos 2 y 3: los datos de la asignación y su confirmación (D.1, D.2, D.4). */
async function PasoDeLosDatos({
  usuario,
  parametros,
  paso,
}: {
  usuario: ContextoDeUsuario;
  parametros: ParametrosDeTarjetasParaAsignar;
  paso: 2 | 3;
}) {
  const opciones = await datosParaAsignar(usuario, parametros.filtros.origen);
  if (!opciones) {
    return (
      <EstadoVacio
        titulo="Elija primero la unidad de origen"
        descripcion="La asignación parte por la unidad que custodia las tarjetas y las tarjetas que se asignan."
      >
        <Button asChild>
          <Link href={RUTA}>Elegir tarjetas</Link>
        </Button>
      </EstadoVacio>
    );
  }
  return (
    <section aria-labelledby="paso-actual" className="space-y-4">
      <h2 id="paso-actual" className="text-lg font-semibold">
        {paso === 2 ? 'Datos de la asignación' : 'Confirmación'}
      </h2>
      {paso === 2 ? (
        <DatosDeLaAsignacion opciones={opciones} />
      ) : (
        <ConfirmacionDeLaAsignacion opciones={opciones} />
      )}
    </section>
  );
}

/**
 * Nueva asignación (D.1, D.2, D.4; RN-02, RN-27 a RN-29), en tres pasos: las tarjetas Disponibles y
 * sin vencer de una unidad; el centro de responsabilidad, el responsable, la finalidad y los
 * beneficiarios; y la confirmación, que registra la asignación con su folio y lleva a su detalle.
 */
export default async function NuevaAsignacion({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('asignaciones.crear');
  const busqueda = await searchParams;
  const paso = pasoDeLaUrl(busqueda.paso);
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_TARJETAS_PARA_ASIGNAR);

  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <EnlaceDeRegreso href="/asignaciones">Volver a Asignaciones</EnlaceDeRegreso>
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Nueva asignación</h1>
          <p className="max-w-2xl text-muted-foreground">
            Asigna tarjetas disponibles a un centro de responsabilidad, con su responsable y su
            finalidad. Las tarjetas pasan a «Asignada» y la asignación queda con su folio.
          </p>
        </div>
        <PasosDeLaAsignacion actual={paso} />
      </div>

      {paso === 1 ? (
        <PasoDeLasTarjetas usuario={usuario} parametros={parametros} busqueda={busqueda} />
      ) : (
        <PasoDeLosDatos usuario={usuario} parametros={parametros} paso={paso} />
      )}
    </div>
  );
}

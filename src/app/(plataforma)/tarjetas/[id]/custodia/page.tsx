import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { EstadoVacio } from '@/components/comunes/estado-vacio';
import {
  ContadorDeResultados,
  enlaceDePaginaDe,
  PaginadorDeListado,
} from '@/components/comunes/tabla-paginada';
import { EstadoDeLaCadena, ListaDeEslabones } from '@/components/tarjetas/cadena-de-custodia';
import { EncabezadoDeTarjeta } from '@/components/tarjetas/encabezado-de-tarjeta';
import {
  calcularPaginacion,
  leerParametrosDeListado,
  type ParametrosDeBusqueda,
} from '@/lib/listados';
import { cadenaDeCustodia } from '@/server/consultas/cadena-de-custodia';
import { LISTADO_DE_MOVIMIENTOS, obtenerFichaDeTarjeta } from '@/server/consultas/tarjetas';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Cadena de custodia de la tarjeta' };

/**
 * «Cadena de custodia» de la ficha de la tarjeta (D.6, RN-34): cada eslabón en que la tarjeta pasó de
 * una unidad o de una persona a otra, del registro a la custodia actual, con su fecha y su
 * comprobante, y si la cadena tiene vacíos. Lo ve quien ve la tarjeta.
 */
export default async function CadenaDeCustodiaDeLaTarjeta({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('tarjetas.ver');
  const { id } = await params;
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_MOVIMIENTOS);
  const [ficha, cadena] = await Promise.all([
    obtenerFichaDeTarjeta(usuario, id),
    cadenaDeCustodia(usuario, id, parametros),
  ]);
  if (!ficha || !cadena) notFound();
  const ruta = `/tarjetas/${ficha.id}/custodia`;
  const paginacion = calcularPaginacion(cadena.total, parametros.pagina, parametros.tamano);

  return (
    <div className="space-y-6">
      <EncabezadoDeTarjeta ficha={ficha} actual={ruta} />
      <p className="max-w-3xl text-muted-foreground">
        Cada traspaso de la custodia de la tarjeta, del registro a quien la tiene hoy: de quién a
        quién, cuándo y con qué comprobante. Cada eslabón empieza donde terminó el anterior.
      </p>
      <div className="space-y-4">
        {/* Sin eslabones también es un vacío: toda tarjeta nace con su registro (RN-34). */}
        <EstadoDeLaCadena vacios={cadena.vacios} />
        {cadena.total === 0 ? (
          <EstadoVacio
            titulo="Sin eslabones"
            descripcion="Esta tarjeta no tiene movimientos de custodia."
          />
        ) : (
          <>
            <ContadorDeResultados paginacion={paginacion} />
            <ListaDeEslabones identificador={ficha.identificador} eslabones={cadena.eslabones} />
            <PaginadorDeListado
              paginacion={paginacion}
              enlaceDePagina={enlaceDePaginaDe(ruta, busqueda)}
            />
          </>
        )}
      </div>
    </div>
  );
}

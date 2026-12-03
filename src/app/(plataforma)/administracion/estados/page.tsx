import type { Metadata } from 'next';
import Link from 'next/link';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EstadoVacio } from '@/components/comunes/estado-vacio';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { TablaCompleta, type ColumnaDeTablaCompleta } from '@/components/comunes/tabla-completa';
import { Button } from '@/components/ui/button';
import { listarEstados, subestadosDeTarjeta, type FilaDeEstado } from '@/server/consultas/estados';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Estados' };

const RUTA = '/administracion/estados';

/**
 * Estados (L.4, C.8): los estados de la tarjeta, la asignación, la rendición, el gasto y el ticket,
 * con su etiqueta como se ve, los subestados de la tarjeta y el enlace a sus transiciones. Los
 * estados los fijan las bases: aquí se cambia cómo se muestran.
 */
export default async function Estados() {
  const usuario = await exigirPermisoNacionalEnPagina('admin.catalogos');
  const [entidades, subestados] = await Promise.all([
    listarEstados(usuario),
    subestadosDeTarjeta(usuario),
  ]);
  const hayEstados = entidades.some((entidad) => entidad.estados.length > 0);

  const columnas: ColumnaDeTablaCompleta<FilaDeEstado>[] = [
    {
      clave: 'estado',
      titulo: 'Estado',
      ancho: 'md:w-56',
      celda: (fila) => (
        <Link href={`${RUTA}/${fila.id}`} className="inline-flex min-h-11 items-center md:min-h-0">
          <EtiquetaEstado etiqueta={fila.etiqueta} tono={fila.tono} />
        </Link>
      ),
    },
    {
      clave: 'codigo',
      titulo: 'Código',
      ancho: 'md:w-48',
      celda: (fila) => <span className="text-muted-foreground">{fila.codigo}</span>,
    },
    {
      clave: 'descripcion',
      titulo: 'Descripción',
      celda: (fila) => (
        <span className="block min-w-56 whitespace-normal text-muted-foreground">
          {fila.descripcion || '—'}
        </span>
      ),
    },
  ];
  const columnasDeTarjeta: ColumnaDeTablaCompleta<FilaDeEstado>[] = [
    ...columnas,
    {
      clave: 'subestados',
      titulo: 'Subestados',
      ancho: 'md:w-56',
      celda: (fila) => (
        <span className="block min-w-40 whitespace-normal">
          {subestados.porEstado.get(fila.codigo)?.join(', ') ?? '—'}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-8">
      <EnlaceDeRegreso href="/administracion">Administración</EnlaceDeRegreso>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Estados</h1>
          <p className="max-w-3xl text-muted-foreground">
            Etiqueta, color y descripción de los estados de cada registro, como se ven en toda la
            plataforma. Los estados y su significado los fijan las reglas de negocio: aquí se cambia
            cómo se muestran.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href={`${RUTA}/transiciones`}>Transiciones de la tarjeta</Link>
        </Button>
      </div>

      {!hayEstados ? (
        <EstadoVacio
          titulo="No hay estados"
          descripcion="Los estados se cargan al iniciar la plataforma. Si no aparecen, avise al equipo de soporte."
        />
      ) : (
        entidades.map((entidad) => (
          <section
            key={entidad.entidad}
            aria-labelledby={`estados-${entidad.entidad}`}
            className="space-y-3"
          >
            <h2 id={`estados-${entidad.entidad}`} className="text-lg font-semibold">
              {entidad.nombre}
            </h2>
            <TablaCompleta
              titulo={`Estados de ${entidad.nombre}`}
              columnas={entidad.entidad === 'TARJETA' ? columnasDeTarjeta : columnas}
              filas={entidad.estados}
              claveDeFila={(fila) => fila.id}
            />
            {entidad.entidad === 'TARJETA' && (
              <p className="max-w-3xl text-sm text-muted-foreground">
                Los subestados detallan un estado de la tarjeta, por ejemplo «Extraviada» dentro de
                «Bloqueada», sin cambiar lo que se puede hacer con ella.
                {subestados.catalogoId && (
                  <>
                    {' '}
                    Se administran en el catálogo{' '}
                    <Link
                      href={`/administracion/catalogos/${subestados.catalogoId}`}
                      className="underline"
                    >
                      Subestados de tarjeta
                    </Link>
                    .
                  </>
                )}
              </p>
            )}
          </section>
        ))
      )}
    </div>
  );
}

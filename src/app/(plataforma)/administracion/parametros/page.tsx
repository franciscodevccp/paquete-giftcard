import type { Metadata } from 'next';
import Link from 'next/link';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EstadoVacio } from '@/components/comunes/estado-vacio';
import { TablaCompleta, type ColumnaDeTablaCompleta } from '@/components/comunes/tabla-completa';
import { formatearFechaHora } from '@/lib/formato';
import { listarParametros, type FilaDeParametro } from '@/server/consultas/parametros';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Parámetros y reglas de negocio' };

const RUTA = '/administracion/parametros';

/**
 * Parámetros y reglas de negocio (L.1, L.4, J.12; docs/05-reglas-de-negocio.md, sección 11): plazos,
 * límites y reglas, agrupados por módulo, con el valor vigente y quién lo cambió. Un cambio rige
 * desde que se guarda, sin desplegar.
 */
export default async function Parametros() {
  const usuario = await exigirPermisoNacionalEnPagina('admin.parametros');
  const modulos = await listarParametros(usuario);

  const columnas: ColumnaDeTablaCompleta<FilaDeParametro>[] = [
    {
      clave: 'nombre',
      titulo: 'Parámetro',
      ancho: 'md:w-72',
      celda: (fila) => (
        <Link href={`${RUTA}/${fila.id}`} className="hover:underline">
          {fila.nombre}
        </Link>
      ),
    },
    {
      clave: 'descripcion',
      titulo: 'Descripción',
      celda: (fila) => (
        <span className="block min-w-56 whitespace-normal text-muted-foreground">
          {fila.descripcion}
        </span>
      ),
    },
    {
      clave: 'valor',
      titulo: 'Valor',
      ancho: 'md:w-48',
      celda: (fila) => (
        <span className="block min-w-32 whitespace-normal">
          {fila.valor}
          {!fila.editable && (
            <span className="block text-xs text-muted-foreground">
              No se cambia desde la plataforma
            </span>
          )}
        </span>
      ),
    },
    {
      clave: 'cambio',
      titulo: 'Último cambio',
      ancho: 'md:w-44',
      celda: (fila) =>
        fila.actualizadoEn ? (
          <span className="block min-w-40 whitespace-normal">
            {formatearFechaHora(fila.actualizadoEn)}
            <span className="block text-muted-foreground">{fila.actualizadoPor ?? '—'}</span>
          </span>
        ) : (
          <span className="text-muted-foreground">Valor inicial</span>
        ),
    },
  ];

  return (
    <div className="space-y-8">
      <EnlaceDeRegreso href="/administracion">Administración</EnlaceDeRegreso>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Parámetros y reglas de negocio</h1>
        <p className="max-w-3xl text-muted-foreground">
          Plazos, límites y reglas de la plataforma, agrupados por módulo. Un cambio rige desde que
          se guarda, sin desplegar, y queda en la bitácora de auditoría.
        </p>
      </div>

      {modulos.length === 0 ? (
        <EstadoVacio
          titulo="No hay parámetros"
          descripcion="Los parámetros se cargan al iniciar la plataforma. Si no aparecen, avise al equipo de soporte."
        />
      ) : (
        modulos.map((modulo) => (
          <section
            key={modulo.modulo}
            aria-labelledby={`modulo-${modulo.modulo}`}
            className="space-y-3"
          >
            <h2 id={`modulo-${modulo.modulo}`} className="text-lg font-semibold">
              {modulo.nombre}
            </h2>
            <TablaCompleta
              titulo={`Parámetros de ${modulo.nombre}`}
              columnas={columnas}
              filas={modulo.parametros}
              claveDeFila={(fila) => fila.id}
            />
          </section>
        ))
      )}
    </div>
  );
}

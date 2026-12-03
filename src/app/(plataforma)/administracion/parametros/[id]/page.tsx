import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import {
  NavegacionDeSecciones,
  seccionesDeFicha,
} from '@/components/comunes/navegacion-de-secciones';
import { FormularioDeParametro } from '@/components/configuracion/formulario-de-parametro';
import { formatearFechaHora } from '@/lib/formato';
import { obtenerParametro } from '@/server/consultas/parametros';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Parámetro' };

/**
 * Ficha de un parámetro (L.1, L.4, J.12): su descripción, el valor inicial, el rango permitido,
 * quién lo cambió y cuándo, y la edición del valor, que rige desde que se guarda.
 */
export default async function FichaDeParametro({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirPermisoNacionalEnPagina('admin.parametros');
  const { id } = await params;
  const parametro = await obtenerParametro(usuario, id);
  if (!parametro) notFound();
  const ruta = `/administracion/parametros/${parametro.id}`;

  return (
    <div className="space-y-8">
      <EnlaceDeRegreso href="/administracion/parametros">
        Parámetros y reglas de negocio
      </EnlaceDeRegreso>
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold break-words">{parametro.nombre}</h1>
        <p className="text-sm text-muted-foreground">{parametro.modulo}</p>
        <p className="max-w-2xl text-muted-foreground">{parametro.descripcion}</p>
      </div>

      <NavegacionDeSecciones
        etiqueta="Secciones de la ficha"
        secciones={seccionesDeFicha(ruta)}
        actual={ruta}
      />

      <section aria-labelledby="datos-del-parametro" className="space-y-3">
        <h2 id="datos-del-parametro" className="text-lg font-semibold">
          Datos del parámetro
        </h2>
        <dl className="grid max-w-xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Valor vigente</dt>
          <dd>{parametro.valor}</dd>
          <dt className="text-muted-foreground">Valor inicial</dt>
          <dd>{parametro.inicial}</dd>
          <dt className="text-muted-foreground">Rango permitido</dt>
          <dd>{parametro.rango}</dd>
          <dt className="text-muted-foreground">Último cambio</dt>
          <dd>
            {parametro.actualizadoEn
              ? `${formatearFechaHora(parametro.actualizadoEn)}, por ${parametro.actualizadoPor ?? '—'}`
              : 'Nadie lo ha cambiado'}
          </dd>
          <dt className="text-muted-foreground">Clave</dt>
          <dd className="font-mono text-xs break-all">{parametro.clave}</dd>
        </dl>
      </section>

      <section aria-labelledby="cambiar-valor" className="space-y-3">
        <h2 id="cambiar-valor" className="text-lg font-semibold">
          Cambiar el valor
        </h2>
        {parametro.editable ? (
          <>
            <p className="max-w-2xl text-sm text-muted-foreground">
              El valor nuevo rige desde que se guarda, sin desplegar, y el cambio queda en la
              bitácora de auditoría.
            </p>
            {/* La versión en la clave rehace el formulario después de guardar, con la versión nueva. */}
            <FormularioDeParametro
              key={parametro.version}
              parametro={{
                id: parametro.id,
                version: parametro.version,
                tipo: parametro.tipo,
                rango: parametro.rango,
                opciones: parametro.opciones,
                valor: parametro.valorEnElFormulario,
              }}
            />
          </>
        ) : (
          <p className="max-w-2xl text-sm text-muted-foreground">
            Este parámetro se muestra, pero no se cambia desde la plataforma.
          </p>
        )}
      </section>
    </div>
  );
}

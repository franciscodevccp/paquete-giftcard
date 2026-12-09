import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { FormularioDeRegla } from '@/components/alertas/formulario-de-regla';
import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import {
  NavegacionDeSecciones,
  seccionesDeFicha,
} from '@/components/comunes/navegacion-de-secciones';
import { FormularioDeParametro } from '@/components/configuracion/formulario-de-parametro';
import { formatearFechaHora } from '@/lib/formato';
import { obtenerReglaDeAlerta, rolesParaDestinatarios } from '@/server/consultas/alertas';
import { obtenerParametro } from '@/server/consultas/parametros';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Regla de alerta' };

/**
 * Ficha de una regla de alerta (L.4, J.12, RN-95): qué la genera, su estado, sus canales y sus
 * destinatarios, que se editan aquí, y su umbral en días, que es un parámetro: lo cambia aquí quien
 * administra los parámetros.
 */
export default async function FichaDeReglaDeAlerta({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const usuario = await exigirPermisoNacionalEnPagina('alertas.configurar');
  const { id } = await params;
  const regla = await obtenerReglaDeAlerta(usuario, id);
  if (!regla) notFound();
  const [roles, umbral] = await Promise.all([
    rolesParaDestinatarios(usuario),
    regla.parametroDelUmbral
      ? obtenerParametro(usuario, regla.parametroDelUmbral.id)
      : Promise.resolve(null),
  ]);
  const ruta = `/administracion/alertas/${regla.id}`;

  return (
    <div className="space-y-8">
      <EnlaceDeRegreso href="/administracion/alertas">Reglas de alerta</EnlaceDeRegreso>
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold break-words">{regla.nombre}</h1>
        <p className="max-w-2xl text-muted-foreground">{regla.descripcion}</p>
      </div>

      <NavegacionDeSecciones
        etiqueta="Secciones de la ficha"
        secciones={seccionesDeFicha(ruta)}
        actual={ruta}
      />

      <section aria-labelledby="datos-de-la-regla" className="space-y-3">
        <h2 id="datos-de-la-regla" className="text-lg font-semibold">
          Datos de la regla
        </h2>
        <dl className="grid max-w-xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Estado</dt>
          <dd>
            {regla.activa ? (
              <EtiquetaEstado etiqueta="Activa" tono="exito" />
            ) : (
              <EtiquetaEstado etiqueta="Desactivada" tono="neutro" />
            )}
          </dd>
          <dt className="text-muted-foreground">Severidad</dt>
          <dd>
            <EtiquetaEstado etiqueta={regla.severidad.etiqueta} tono={regla.severidad.tono} />
          </dd>
          <dt className="text-muted-foreground">Umbral</dt>
          <dd>{regla.umbral ?? 'Sin umbral: se genera cada vez que ocurre'}</dd>
          <dt className="text-muted-foreground">Canales</dt>
          <dd>{regla.canales}</dd>
          <dt className="text-muted-foreground">Destinatarios</dt>
          <dd className="[overflow-wrap:anywhere]">
            {regla.destinatarios.length > 0 ? regla.destinatarios.join(', ') : 'Nadie'}
          </dd>
          <dt className="text-muted-foreground">Último cambio</dt>
          <dd>
            {regla.actualizadoEn
              ? `${formatearFechaHora(regla.actualizadoEn)}, por ${regla.actualizadoPor ?? '—'}`
              : 'Nadie la ha cambiado'}
          </dd>
        </dl>
      </section>

      <section aria-labelledby="editar-regla" className="space-y-3">
        <h2 id="editar-regla" className="text-lg font-semibold">
          Editar la regla
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          El cambio rige desde la próxima revisión, que la plataforma hace cada hora, y queda en la
          bitácora de auditoría.
        </p>
        {/* La versión en la clave rehace el formulario después de guardar, con la versión nueva. */}
        <FormularioDeRegla key={regla.version} regla={regla} roles={roles} />
      </section>

      {regla.parametroDelUmbral && (
        <section aria-labelledby="umbral" className="space-y-3">
          <h2 id="umbral" className="text-lg font-semibold">
            Umbral en días
          </h2>
          {umbral?.editable ? (
            <>
              <p className="max-w-2xl text-sm text-muted-foreground">
                {umbral.nombre}. Rango permitido: {umbral.rango}. Es un parámetro de la plataforma:
                el valor nuevo rige desde la próxima revisión, y el cambio queda en el{' '}
                <Link
                  href={`/administracion/parametros/${umbral.id}/historial`}
                  className="font-medium text-foreground underline-offset-4 hover:underline"
                >
                  historial del parámetro
                </Link>
                .
              </p>
              <FormularioDeParametro
                key={umbral.version}
                parametro={{
                  id: umbral.id,
                  version: umbral.version,
                  tipo: umbral.tipo,
                  rango: umbral.rango,
                  opciones: umbral.opciones,
                  valor: umbral.valorEnElFormulario,
                }}
              />
            </>
          ) : (
            <p className="max-w-2xl text-sm text-muted-foreground">
              {regla.parametroDelUmbral.nombre}: {regla.umbral}. Lo cambia quien administra los
              parámetros de la plataforma.
            </p>
          )}
        </section>
      )}
    </div>
  );
}

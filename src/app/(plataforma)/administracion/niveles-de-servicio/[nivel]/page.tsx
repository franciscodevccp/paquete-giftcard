import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import {
  NavegacionDeSecciones,
  seccionesDeFicha,
} from '@/components/comunes/navegacion-de-secciones';
import { FormularioDeNivelDeServicio } from '@/components/soporte/formulario-de-nivel-de-servicio';
import { formatearFechaHora } from '@/lib/formato';
import { textoDelPlazo } from '@/lib/niveles-de-servicio';
import { NIVELES_DE_SERVICIO_INICIALES } from '@/server/configuracion/niveles-de-servicio';
import { obtenerNivelDeServicio } from '@/server/consultas/niveles-de-servicio';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Nivel de servicio' };

/**
 * Ficha de un nivel de servicio (K.10 a K.13; RN-116): sus plazos vigentes, los de las bases, quién
 * los cambió y cuándo, y la edición, que rige para los tickets que se registren o se reclasifiquen
 * después.
 */
export default async function FichaDeNivelDeServicio({
  params,
}: {
  params: Promise<{ nivel: string }>;
}) {
  const usuario = await exigirPermisoNacionalEnPagina('admin.parametros');
  const { nivel: codigo } = await params;
  const nivel = await obtenerNivelDeServicio(usuario, codigo);
  if (!nivel) notFound();
  const ruta = `/administracion/niveles-de-servicio/${nivel.nivel}`;
  const deLasBases = NIVELES_DE_SERVICIO_INICIALES[nivel.nivel];

  return (
    <div className="space-y-8">
      <EnlaceDeRegreso href="/administracion/niveles-de-servicio">
        Niveles de servicio
      </EnlaceDeRegreso>
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">Nivel {nivel.nombre}</h1>
        <EtiquetaEstado etiqueta={nivel.nombre} tono={nivel.tono} />
        <p className="max-w-2xl text-muted-foreground">{nivel.definicion}</p>
      </div>

      <NavegacionDeSecciones
        etiqueta="Secciones de la ficha"
        secciones={seccionesDeFicha(ruta)}
        actual={ruta}
      />

      <section aria-labelledby="plazos-del-nivel" className="space-y-3">
        <h2 id="plazos-del-nivel" className="text-lg font-semibold">
          Plazos del nivel
        </h2>
        <dl className="grid max-w-xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Respuesta máxima</dt>
          <dd>{nivel.respuesta}</dd>
          <dt className="text-muted-foreground">Solución máxima</dt>
          <dd>{nivel.solucion}</dd>
          <dt className="text-muted-foreground">Valores de las bases</dt>
          <dd>
            Respuesta en {textoDelPlazo(deLasBases.respuesta)} y solución en{' '}
            {textoDelPlazo(deLasBases.solucion)}
          </dd>
          <dt className="text-muted-foreground">Último cambio</dt>
          <dd>
            {nivel.actualizadoEn
              ? `${formatearFechaHora(nivel.actualizadoEn)}, por ${nivel.actualizadoPor ?? '—'}`
              : 'Nadie lo ha cambiado'}
          </dd>
        </dl>
      </section>

      <section aria-labelledby="cambiar-plazos" className="space-y-3">
        <h2 id="cambiar-plazos" className="text-lg font-semibold">
          Cambiar los plazos
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Los plazos nuevos rigen para los tickets que se registren o se reclasifiquen desde que se
          guardan: los vencimientos ya calculados no cambian. La solución no puede vencer antes que
          la respuesta, y el cambio queda en la bitácora de auditoría.
        </p>
        {/* La versión en la clave rehace el formulario después de guardar, con la versión nueva. */}
        <FormularioDeNivelDeServicio
          key={nivel.version}
          nivel={{ nivel: nivel.nivel, version: nivel.version, ...nivel.formulario }}
        />
      </section>
    </div>
  );
}

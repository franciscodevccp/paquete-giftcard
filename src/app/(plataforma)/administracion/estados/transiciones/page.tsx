import type { Metadata } from 'next';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EstadoVacio } from '@/components/comunes/estado-vacio';
import {
  NavegacionDeSecciones,
  seccionesDeFicha,
} from '@/components/comunes/navegacion-de-secciones';
import { FormularioDeTransiciones } from '@/components/configuracion/formulario-de-transiciones';
import { listarTransiciones } from '@/server/consultas/estados';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Transiciones de la tarjeta' };

const RUTA = '/administracion/estados/transiciones';

/**
 * Transiciones de la tarjeta (L.4, C.8; docs/05-reglas-de-negocio.md, sección 1.2): cada cambio de
 * estado con su regla, su acción, su permiso y quién indica el motivo. Las manuales se habilitan o
 * deshabilitan en un solo formulario. El motivo no se edita: toda transición manual lo exige.
 */
export default async function TransicionesDeLaTarjeta() {
  const usuario = await exigirPermisoNacionalEnPagina('admin.catalogos');
  const transiciones = await listarTransiciones(usuario);

  return (
    <div className="space-y-8">
      <EnlaceDeRegreso href="/administracion/estados">Estados</EnlaceDeRegreso>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Transiciones de la tarjeta</h1>
        <p className="max-w-3xl text-muted-foreground">
          Los cambios de estado de la tarjeta que permiten las reglas de negocio, con la acción que
          los hace, el permiso que exige y quién indica el motivo.
        </p>
      </div>

      <NavegacionDeSecciones
        etiqueta="Secciones de la página"
        secciones={seccionesDeFicha(RUTA, 'Transiciones')}
        actual={RUTA}
      />

      {transiciones.length === 0 ? (
        <EstadoVacio
          titulo="No hay transiciones"
          descripcion="Las transiciones se cargan al iniciar la plataforma. Si no aparecen, avise al equipo de soporte."
        />
      ) : (
        // Las versiones en la clave rehacen el formulario después de guardar, con las nuevas.
        <FormularioDeTransiciones
          key={transiciones.map((transicion) => transicion.version).join('.')}
          transiciones={transiciones}
        />
      )}
    </div>
  );
}

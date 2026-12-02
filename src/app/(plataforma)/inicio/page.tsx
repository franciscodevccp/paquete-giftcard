import type { Metadata } from 'next';

import { formatearFechaHora } from '@/lib/formato';
import { ingresoAnterior } from '@/server/consultas/accesos';
import { exigirSesion } from '@/server/sesion';

export const metadata: Metadata = { title: 'Inicio' };

/**
 * Inicio (docs/06-modulos-y-pantallas.md). Por ahora saluda y muestra el ingreso anterior, para que
 * el usuario note un acceso que no reconoce. Los pendientes, las alertas y los accesos directos se
 * suman con sus módulos.
 */
export default async function Inicio() {
  const sesion = await exigirSesion();
  const anterior = await ingresoAnterior(sesion);

  return (
    <div className="space-y-2">
      <h1 className="text-2xl font-semibold">Bienvenido, {sesion.usuario.nombre}</h1>
      <p className="text-muted-foreground">
        {anterior
          ? `Su ingreso anterior fue el ${formatearFechaHora(anterior.fecha)}.`
          : 'Este es su primer ingreso a la plataforma.'}
      </p>
    </div>
  );
}

import type { Metadata } from 'next';
import Link from 'next/link';

import { ContadoresDeAlertas } from '@/components/alertas/contadores-de-alertas';
import { formatearFechaHora } from '@/lib/formato';
import { ingresoAnterior } from '@/server/consultas/accesos';
import { contadoresDeAlertas } from '@/server/consultas/alertas';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirSesion, obtenerContextoDeUsuario } from '@/server/sesion';

export const metadata: Metadata = { title: 'Inicio' };

/**
 * Inicio (docs/06-modulos-y-pantallas.md). Saluda y muestra el ingreso anterior, para que el usuario
 * note un acceso que no reconoce, y, a quien ve las alertas, las alertas activas de las unidades a
 * su cargo por tipo (T7.2). Los pendientes y los accesos directos se suman con sus módulos.
 */
export default async function Inicio() {
  const sesion = await exigirSesion();
  const [anterior, usuario] = await Promise.all([
    ingresoAnterior(sesion),
    obtenerContextoDeUsuario(),
  ]);
  const alertas =
    usuario && tienePermiso(usuario, 'alertas.ver') ? await contadoresDeAlertas(usuario) : null;

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">Bienvenido, {sesion.usuario.nombre}</h1>
        <p className="text-muted-foreground">
          {anterior
            ? `Su ingreso anterior fue el ${formatearFechaHora(anterior.fecha)}.`
            : 'Este es su primer ingreso a la plataforma.'}
        </p>
      </div>
      {alertas && (
        <section aria-labelledby="alertas-activas" className="space-y-3">
          <h2 id="alertas-activas" className="text-lg font-semibold">
            Alertas activas
          </h2>
          <ContadoresDeAlertas contadores={alertas} />
          <Link
            href="/alertas"
            className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline md:min-h-9"
          >
            Ver el centro de alertas
          </Link>
        </section>
      )}
    </div>
  );
}

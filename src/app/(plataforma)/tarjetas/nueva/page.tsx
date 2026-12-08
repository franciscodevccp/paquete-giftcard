import type { Metadata } from 'next';
import Link from 'next/link';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EstadoVacio } from '@/components/comunes/estado-vacio';
import { FormularioDeTarjeta } from '@/components/tarjetas/formulario-de-tarjeta';
import { Button } from '@/components/ui/button';
import { opcionesParaRegistrarTarjeta } from '@/server/consultas/catalogos-de-adquisicion';
import { etiquetasDeEstados } from '@/server/consultas/estados';
import { tieneAlcanceNacional, tienePermiso } from '@/server/permisos/verificar';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Registro individual de tarjetas' };

/**
 * Registro individual de tarjetas (C.1, C.3 a C.7): identificador, proveedor, origen de la
 * adquisición, monto asignado, imputación presupuestaria, cuenta contable, fechas y unidad que la
 * custodia. Proveedores y orígenes se pueden crear en el momento; imputaciones y cuentas contables
 * salen de sus catálogos.
 */
export default async function RegistroIndividualDeTarjetas() {
  const usuario = await exigirPermisoEnPagina('tarjetas.crear');
  const [opciones, estados] = await Promise.all([
    opcionesParaRegistrarTarjeta(usuario),
    etiquetasDeEstados(usuario, 'tarjetas.crear', 'TARJETA'),
  ]);
  const disponible = estados.get('DISPONIBLE')?.etiqueta ?? 'Disponible';
  const administraCatalogos = tieneAlcanceNacional(usuario, 'admin.catalogos');

  const faltante =
    opciones.unidades.length === 0
      ? {
          titulo: 'No hay unidades donde registrar tarjetas',
          descripcion:
            'Su perfil no tiene unidades activas donde registrar tarjetas. Pida a la administración de la plataforma que revise sus roles.',
          enlace: null,
        }
      : opciones.imputaciones.length === 0 || opciones.cuentas.length === 0
        ? {
            titulo: 'Faltan imputaciones presupuestarias o cuentas contables',
            descripcion: administraCatalogos
              ? 'Para registrar tarjetas se necesita al menos una imputación presupuestaria y una cuenta contable activas. Créelas en Catálogos.'
              : 'Para registrar tarjetas se necesita al menos una imputación presupuestaria y una cuenta contable activas. Pida a la administración de la plataforma que las cree.',
            enlace: administraCatalogos
              ? { href: '/administracion/catalogos', texto: 'Ir a Catálogos' }
              : null,
          }
        : null;

  return (
    <div className="space-y-6">
      {tienePermiso(usuario, 'tarjetas.ver') && (
        <EnlaceDeRegreso href="/tarjetas">Volver a Tarjetas</EnlaceDeRegreso>
      )}
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Registro individual de tarjetas</h1>
        <p className="max-w-3xl text-muted-foreground">
          La tarjeta queda en estado «{disponible}», en custodia de la unidad que elija. Nunca se
          registra su clave ni su código de canje. Al registrarla, se abre su ficha.
        </p>
      </div>
      {faltante ? (
        <EstadoVacio titulo={faltante.titulo} descripcion={faltante.descripcion}>
          {faltante.enlace && (
            <Button asChild>
              <Link href={faltante.enlace.href}>{faltante.enlace.texto}</Link>
            </Button>
          )}
        </EstadoVacio>
      ) : (
        <FormularioDeTarjeta opciones={opciones} />
      )}
    </div>
  );
}

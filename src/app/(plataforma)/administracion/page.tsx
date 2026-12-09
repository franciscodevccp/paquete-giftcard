import { ChevronRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';

import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { tieneAlcanceNacional, tienePermiso } from '@/server/permisos/verificar';
import { exigirAlgunPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Administración' };

/**
 * Secciones de Administración que ya existen (docs/06-modulos-y-pantallas.md, «13. Administración»).
 * Cada tarea suma la suya al construir su pantalla.
 */
const SECCIONES: readonly {
  titulo: string;
  descripcion: string;
  ruta: string;
  permiso: ClaveDePermiso;
  /** Vale para toda la institución: exige el permiso con alcance nacional. */
  nacional?: boolean;
}[] = [
  {
    titulo: 'Usuarios',
    descripcion:
      'Crear, editar, bloquear, desbloquear y desactivar usuarios. Roles, sesiones y carga masiva.',
    ruta: '/administracion/usuarios',
    permiso: 'admin.usuarios',
  },
  {
    titulo: 'Perfiles y roles',
    descripcion: 'Roles con su matriz de permisos y los usuarios que tienen cada uno.',
    ruta: '/administracion/roles',
    permiso: 'admin.roles',
    nacional: true,
  },
  {
    titulo: 'Unidades organizacionales',
    descripcion: 'Árbol de unidades. Crear, editar, desactivar y carga masiva.',
    ruta: '/administracion/unidades',
    permiso: 'admin.unidades',
  },
  {
    titulo: 'Centros de responsabilidad',
    descripcion: 'Catálogo ligado a unidades.',
    ruta: '/administracion/centros-responsabilidad',
    permiso: 'admin.unidades',
  },
  {
    titulo: 'Catálogos',
    descripcion:
      'Listas de valores que se ofrecen al llenar los registros: agregar, editar, desactivar y reactivar valores.',
    ruta: '/administracion/catalogos',
    permiso: 'admin.catalogos',
    nacional: true,
  },
  {
    titulo: 'Estados',
    descripcion:
      'Etiqueta, color y descripción de cada estado; subestados y transiciones de la tarjeta.',
    ruta: '/administracion/estados',
    permiso: 'admin.catalogos',
    nacional: true,
  },
  {
    titulo: 'Parámetros y reglas de negocio',
    descripcion: 'Plazos, límites y reglas, con el valor actual y quién lo cambió.',
    ruta: '/administracion/parametros',
    permiso: 'admin.parametros',
    nacional: true,
  },
  {
    titulo: 'Reglas de alerta',
    descripcion: 'Qué alertas se generan, sus umbrales en días, sus canales y quién las recibe.',
    ruta: '/administracion/alertas',
    permiso: 'alertas.configurar',
    nacional: true,
  },
  {
    titulo: 'Flujos de aprobación',
    descripcion:
      'Niveles de revisión y aprobación de las rendiciones, con sus condiciones y su prioridad.',
    ruta: '/administracion/flujos',
    permiso: 'admin.flujos',
    nacional: true,
  },
  {
    titulo: 'Correos enviados',
    descripcion: 'Bandeja de salida con el estado de cada correo, y envío de una alerta de prueba.',
    ruta: '/administracion/correos',
    permiso: 'admin.correos',
    nacional: true,
  },
  {
    titulo: 'Niveles de servicio',
    descripcion: 'Plazos máximos de respuesta y de solución de los tickets de soporte, por nivel.',
    ruta: '/administracion/niveles-de-servicio',
    permiso: 'admin.parametros',
    nacional: true,
  },
  {
    titulo: 'Feriados',
    descripcion: 'Días que no cuentan en los plazos de soporte: agregar, renombrar y desactivar.',
    ruta: '/administracion/feriados',
    permiso: 'admin.parametros',
    nacional: true,
  },
  {
    titulo: 'Avisos de mantención',
    descripcion:
      'Publicar las mantenciones con 48 horas de anticipación, registrar su autorización y finalizarlas.',
    ruta: '/administracion/avisos',
    permiso: 'soporte.publicar_avisos',
    nacional: true,
  },
];

/** Administración: entrada a las secciones que permite el perfil del usuario. */
export default async function Administracion() {
  const usuario = await exigirAlgunPermisoEnPagina(SECCIONES.map((seccion) => seccion.permiso));
  const visibles = SECCIONES.filter((seccion) =>
    seccion.nacional
      ? tieneAlcanceNacional(usuario, seccion.permiso)
      : tienePermiso(usuario, seccion.permiso),
  );

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Administración</h1>
      <ul className="grid gap-3 md:grid-cols-2">
        {visibles.map((seccion) => (
          <li key={seccion.ruta}>
            <Link
              href={seccion.ruta}
              className="flex min-h-11 items-center justify-between gap-4 rounded-lg border p-4 transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <span className="space-y-1">
                <span className="block font-medium">{seccion.titulo}</span>
                <span className="block text-sm text-muted-foreground">{seccion.descripcion}</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

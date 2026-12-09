import { etiquetaDeProveedor } from '@/lib/catalogos-de-adquisicion';
import type { EntidadConEstado } from '@/lib/estados';
import { PERMISO_DE_REPORTES } from '@/server/consultas/reportes';
import { etiquetasDeEstados } from '@/server/consultas/estados';
import { db } from '@/server/db';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { exigirPermiso, unidadesEnAlcance } from '@/server/permisos/verificar';

import type { Opcion } from './definicion';

/**
 * Opciones de los filtros propios de los reportes. Cada una comprueba `reportes.ver`, el permiso de
 * la pantalla que las muestra (docs/03-roles-y-permisos.md, fila de catálogos y estados), y ofrece
 * solo lo del alcance cuando el dato tiene unidad.
 */

/** Los proveedores, que valen para toda la institución: también los desactivados, que tienen historia. */
export async function opcionesDeProveedores(usuario: ContextoDeUsuario): Promise<Opcion[]> {
  exigirPermiso(usuario, PERMISO_DE_REPORTES);
  const proveedores = await db.proveedor.findMany({
    select: { id: true, rut: true, razonSocial: true, nombreFantasia: true },
  });
  return proveedores
    .map((proveedor) => ({ valor: proveedor.id, etiqueta: etiquetaDeProveedor(proveedor) }))
    .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, 'es'));
}

/** Los estados de la lista, en su orden, con su etiqueta vigente. */
export async function opcionesDeEstados(
  usuario: ContextoDeUsuario,
  entidad: EntidadConEstado,
  codigos: readonly string[],
): Promise<Opcion[]> {
  const etiquetas = await etiquetasDeEstados(usuario, PERMISO_DE_REPORTES, entidad);
  return codigos.map((codigo) => ({
    valor: codigo,
    etiqueta: etiquetas.get(codigo)?.etiqueta ?? codigo,
  }));
}

/** Los centros de responsabilidad de las unidades del alcance, también los desactivados. */
export async function opcionesDeCentros(usuario: ContextoDeUsuario): Promise<Opcion[]> {
  exigirPermiso(usuario, PERMISO_DE_REPORTES);
  const centros = await db.centroResponsabilidad.findMany({
    where: { unidad: unidadesEnAlcance(usuario, PERMISO_DE_REPORTES) },
    orderBy: { codigo: 'asc' },
    select: { id: true, codigo: true, nombre: true },
  });
  return centros.map((centro) => ({
    valor: centro.id,
    etiqueta: `${centro.codigo} · ${centro.nombre}`,
  }));
}

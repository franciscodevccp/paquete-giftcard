import {
  Bell,
  ChartColumn,
  CircleHelp,
  ClipboardCheck,
  CreditCard,
  FileText,
  HandCoins,
  House,
  LifeBuoy,
  ReceiptText,
  Settings,
  ShieldCheck,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

export type EntradaDeMenu = {
  titulo: string;
  ruta: string;
  /**
   * Permiso mínimo para ver la entrada. `modulo.*` significa cualquier permiso de ese módulo, como
   * `admin.*`, y `null`, que la ven todos.
   */
  permiso: string | null;
  icono: LucideIcon;
};

/** Menú principal: orden, nombres, rutas y permisos de docs/06-modulos-y-pantallas.md. */
export const MENU_PRINCIPAL: readonly EntradaDeMenu[] = [
  { titulo: 'Inicio', ruta: '/inicio', permiso: 'panel.ver', icono: House },
  { titulo: 'Tarjetas', ruta: '/tarjetas', permiso: 'tarjetas.ver', icono: CreditCard },
  {
    titulo: 'Asignación y entrega',
    ruta: '/asignaciones',
    permiso: 'asignaciones.ver',
    icono: HandCoins,
  },
  {
    titulo: 'Rendición de gastos',
    ruta: '/rendiciones',
    permiso: 'rendiciones.ver',
    icono: ReceiptText,
  },
  {
    titulo: 'Revisión y aprobación',
    ruta: '/revision',
    permiso: 'revision.ver',
    icono: ClipboardCheck,
  },
  { titulo: 'Saldos y reintegros', ruta: '/saldos', permiso: 'saldos.ver', icono: Wallet },
  { titulo: 'Alertas', ruta: '/alertas', permiso: 'alertas.ver', icono: Bell },
  { titulo: 'Documentos', ruta: '/documentos', permiso: 'documentos.ver', icono: FileText },
  { titulo: 'Reportes', ruta: '/reportes', permiso: 'reportes.ver', icono: ChartColumn },
  { titulo: 'Auditoría', ruta: '/auditoria', permiso: 'auditoria.*', icono: ShieldCheck },
  { titulo: 'Soporte', ruta: '/soporte', permiso: 'soporte.crear_ticket', icono: LifeBuoy },
  { titulo: 'Administración', ruta: '/administracion', permiso: 'admin.*', icono: Settings },
  { titulo: 'Ayuda', ruta: '/ayuda', permiso: null, icono: CircleHelp },
];

/**
 * El usuario ve la entrada si tiene su permiso (B.2). Ocultarla es solo comodidad: cada pantalla
 * exige el permiso en el servidor.
 */
export function puedeVerEntrada(permisos: ReadonlySet<string>, entrada: EntradaDeMenu): boolean {
  if (entrada.permiso === null) return true;
  if (entrada.permiso.endsWith('.*')) {
    const modulo = entrada.permiso.slice(0, -1);
    return [...permisos].some((clave) => clave.startsWith(modulo));
  }
  return permisos.has(entrada.permiso);
}

/** Rutas de las entradas del menú que el usuario puede ver, en el orden del menú. */
export function rutasVisibles(permisos: ReadonlySet<string>): string[] {
  return MENU_PRINCIPAL.filter((entrada) => puedeVerEntrada(permisos, entrada)).map(
    (entrada) => entrada.ruta,
  );
}

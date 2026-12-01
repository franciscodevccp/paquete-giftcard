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
   * Permiso mínimo para ver la entrada. `admin.*` significa cualquier permiso de administración, y
   * `null`, que la ven todos. El menú se filtra por permisos en la tarea T1.4.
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
  {
    titulo: 'Auditoría',
    ruta: '/auditoria/bitacora',
    permiso: 'auditoria.ver_bitacora',
    icono: ShieldCheck,
  },
  { titulo: 'Soporte', ruta: '/soporte', permiso: 'soporte.crear_ticket', icono: LifeBuoy },
  { titulo: 'Administración', ruta: '/administracion', permiso: 'admin.*', icono: Settings },
  { titulo: 'Ayuda', ruta: '/ayuda', permiso: null, icono: CircleHelp },
];

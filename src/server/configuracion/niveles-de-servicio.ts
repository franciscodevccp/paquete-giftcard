import type { Plazo } from '@/lib/niveles-de-servicio';
import type { NivelDeTicket } from '@/lib/tickets';

/**
 * Tabla de niveles de servicio (K.10 a K.13; RN-116; `docs/05`, sección 9) y feriados iniciales
 * (RN-117, supuesto S-08). La copia de la configuración los crea si faltan, al iniciar el servidor
 * y en la semilla, sin pisar lo que cambió el administrador.
 */

/** Plazos máximos de cada nivel, con los valores de las bases. */
export const NIVELES_DE_SERVICIO_INICIALES: Record<
  NivelDeTicket,
  { respuesta: Plazo; solucion: Plazo }
> = {
  CRITICO: {
    respuesta: { cantidad: 4, unidad: 'HORAS_HABILES' },
    solucion: { cantidad: 24, unidad: 'HORAS_HABILES' },
  },
  ALTO: {
    respuesta: { cantidad: 8, unidad: 'HORAS_HABILES' },
    solucion: { cantidad: 3, unidad: 'DIAS_HABILES' },
  },
  MEDIO: {
    respuesta: { cantidad: 1, unidad: 'DIAS_HABILES' },
    solucion: { cantidad: 5, unidad: 'DIAS_HABILES' },
  },
  BAJO: {
    respuesta: { cantidad: 2, unidad: 'DIAS_HABILES' },
    solucion: { cantidad: 10, unidad: 'DIAS_HABILES' },
  },
};

/**
 * Feriados nacionales de Chile de 2026 y 2027 (Ley 2.977 y sus modificaciones; S-08). San Pedro y
 * San Pablo y el Encuentro de Dos Mundos se trasladan al lunes (Ley 19.668), y en 2027 el 17 de
 * septiembre es feriado porque el 18 cae sábado (Ley 20.983). El administrador agrega los de los años
 * siguientes y los regionales que correspondan.
 */
export const FERIADOS_INICIALES: readonly { fecha: string; nombre: string }[] = [
  { fecha: '2026-01-01', nombre: 'Año Nuevo' },
  { fecha: '2026-04-03', nombre: 'Viernes Santo' },
  { fecha: '2026-04-04', nombre: 'Sábado Santo' },
  { fecha: '2026-05-01', nombre: 'Día Nacional del Trabajo' },
  { fecha: '2026-05-21', nombre: 'Día de las Glorias Navales' },
  { fecha: '2026-06-21', nombre: 'Día Nacional de los Pueblos Indígenas' },
  { fecha: '2026-06-29', nombre: 'San Pedro y San Pablo' },
  { fecha: '2026-07-16', nombre: 'Día de la Virgen del Carmen' },
  { fecha: '2026-08-15', nombre: 'Asunción de la Virgen' },
  { fecha: '2026-09-18', nombre: 'Independencia Nacional' },
  { fecha: '2026-09-19', nombre: 'Día de las Glorias del Ejército' },
  { fecha: '2026-10-12', nombre: 'Encuentro de Dos Mundos' },
  { fecha: '2026-10-31', nombre: 'Día Nacional de las Iglesias Evangélicas y Protestantes' },
  { fecha: '2026-11-01', nombre: 'Día de Todos los Santos' },
  { fecha: '2026-12-08', nombre: 'Inmaculada Concepción' },
  { fecha: '2026-12-25', nombre: 'Navidad' },
  { fecha: '2027-01-01', nombre: 'Año Nuevo' },
  { fecha: '2027-03-26', nombre: 'Viernes Santo' },
  { fecha: '2027-03-27', nombre: 'Sábado Santo' },
  { fecha: '2027-05-01', nombre: 'Día Nacional del Trabajo' },
  { fecha: '2027-05-21', nombre: 'Día de las Glorias Navales' },
  { fecha: '2027-06-21', nombre: 'Día Nacional de los Pueblos Indígenas' },
  { fecha: '2027-06-28', nombre: 'San Pedro y San Pablo' },
  { fecha: '2027-07-16', nombre: 'Día de la Virgen del Carmen' },
  { fecha: '2027-08-15', nombre: 'Asunción de la Virgen' },
  { fecha: '2027-09-17', nombre: 'Feriado adicional de Fiestas Patrias' },
  { fecha: '2027-09-18', nombre: 'Independencia Nacional' },
  { fecha: '2027-09-19', nombre: 'Día de las Glorias del Ejército' },
  { fecha: '2027-10-11', nombre: 'Encuentro de Dos Mundos' },
  { fecha: '2027-10-31', nombre: 'Día Nacional de las Iglesias Evangélicas y Protestantes' },
  { fecha: '2027-11-01', nombre: 'Día de Todos los Santos' },
  { fecha: '2027-12-08', nombre: 'Inmaculada Concepción' },
  { fecha: '2027-12-25', nombre: 'Navidad' },
];

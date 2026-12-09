import { execFileSync } from 'node:child_process';

import { digitoVerificador, formatearRut } from '../../../src/lib/rut';
import { entornoLocalDeDesarrollo } from '../../entorno-local.mts';

/**
 * Prepara datos en la base del equipo con tests/e2e/utilidades/preparar-datos.ts (en un carril, en
 * su base). Solo sirve sin `E2E_URL`: contra otro servidor no hay acceso a su base.
 */
function preparar(argumentos: string[]): string {
  return execFileSync(
    process.execPath,
    ['--import', 'tsx', 'tests/e2e/utilidades/preparar-datos.ts', ...argumentos],
    {
      env: { ...process.env, ...entornoLocalDeDesarrollo() },
      encoding: 'utf8',
    },
  );
}

export const hayBaseLocal = !process.env.E2E_URL;

export const MOTIVO_SIN_BASE_LOCAL = 'Necesita la base del equipo para preparar sus datos';

/** Correo propio de una prueba: cada corrida y cada perfil usa uno distinto. */
export function correoDePrueba(nombre: string, perfil: string): string {
  return `${nombre}-${perfil}-${Date.now()}@ejemplo.cl`;
}

export function crearUsuarioDePrueba(
  correo: string,
  clave: string,
  { debeCambiarClave = false } = {},
): void {
  preparar(['usuario', correo, clave, ...(debeCambiarClave ? ['debe-cambiar'] : [])]);
}

/** Código del último enlace de recuperación de la cuenta, como si se abriera el correo. */
export function codigoDelEnlaceDeRecuperacion(correo: string): string {
  return preparar(['enlace', correo]).trim();
}

/** Asigna a la cuenta un rol de sistema, con alcance nacional. */
export function asignarRolDePrueba(correo: string, rol: string): void {
  preparar(['rol', correo, rol]);
}

/**
 * Crea una imputación presupuestaria y una cuenta contable activas, propias de la prueba, y devuelve
 * cómo las ofrece el formulario de registro de tarjetas.
 */
export function crearCatalogosDePrueba(sufijo: string): { imputacion: string; cuenta: string } {
  preparar(['catalogos', sufijo]);
  return {
    imputacion: `I-${sufijo} · Imputación de prueba ${sufijo} (24-01-004)`,
    cuenta: `C-${sufijo} · Cuenta de prueba ${sufijo}`,
  };
}

/**
 * Deja activos el proveedor, la orden de compra, la imputación y la cuenta contable de los archivos
 * de carga masiva C-01 y C-02, y la tarjeta GC-DEMO-0001 (docs/09-datos-demo.md), si no existen.
 */
export function prepararCargaDemo(): void {
  preparar(['carga-demo']);
}

/**
 * Un proveedor activo con un RUT válido y una orden de compra suya, propios de la prueba, para
 * registrar tarjetas. Devuelve cómo se ofrecen en el formulario.
 */
export function crearAdquisicionDePrueba(sufijo: string): { proveedor: string; origen: string } {
  const cuerpo = 50_000_000 + Math.floor(Math.random() * 40_000_000);
  const rut = `${cuerpo}-${digitoVerificador(cuerpo)}`;
  preparar(['adquisicion', sufijo, rut]);
  return {
    proveedor: `Proveedor de prueba ${sufijo} · ${formatearRut(rut)}`,
    origen: `Orden de compra OC${sufijo}`,
  };
}

/**
 * Asigna una tarjeta Disponible con el servicio de la plataforma (T3.2), a nombre de la cuenta
 * `correo`, al centro de responsabilidad de prueba de la unidad que la custodia: queda Asignada, con
 * su folio y su movimiento «Asignación». La cuenta necesita `asignaciones.crear` sobre esa unidad.
 */
export function asignarTarjetaDePrueba(identificador: string, correo: string): void {
  preparar(['asignacion', identificador, correo]);
}

/**
 * Unidades de origen y de destino, una persona de cada una y 27 tarjetas Disponibles en la de
 * origen (más de una página de la lista), propias de la prueba del traspaso de custodia (T3.1).
 * Devuelve cómo se ofrecen en el formulario.
 */
export function prepararTraspasoDePrueba(sufijo: string, clave: string) {
  preparar(['traspaso', sufijo, clave]);
  const origen = `TO-${sufijo}`;
  const destino = `TD-${sufijo}`;
  return {
    origen: `${origen} · Origen de prueba ${sufijo}`,
    destino: `${destino} · Destino de prueba ${sufijo}`,
    entrega: `Entrega ${sufijo} · ${origen}`,
    recibe: `Recibe ${sufijo} · ${destino}`,
    tarjeta: (numero: number) => `E2E-${sufijo}-${String(numero).padStart(2, '0')}`,
  };
}

/**
 * Unidad de origen con un centro de responsabilidad, una persona y tres tarjetas Disponibles, propias
 * de la prueba del asistente de asignación (T3.2). Devuelve cómo se ofrecen en el asistente.
 */
export function prepararAsignacionDePrueba(sufijo: string, clave: string) {
  preparar(['asistente', sufijo, clave]);
  const unidad = `AO-${sufijo}`;
  return {
    origen: `${unidad} · Unidad de asignación ${sufijo}`,
    centro: `CR-${sufijo} · Centro de prueba ${sufijo}`,
    responsable: `Responsable ${sufijo} · ${unidad}`,
    nombreDelResponsable: `Responsable ${sufijo}`,
    codigoDeLaUnidad: unidad,
    codigoDelCentro: `CR-${sufijo}`,
    tarjeta: (numero: number) => `E2A-${sufijo}-${String(numero).padStart(2, '0')}`,
  };
}

/**
 * Unidad con un centro de responsabilidad, la persona que entrega, la responsable y una asignación
 * «Emitida» de dos tarjetas a su cargo, registrada por la cuenta `correo`, propias de la prueba de
 * la entrega y la recepción (T3.3). La cuenta necesita `asignaciones.crear` sobre el Biobío. La
 * responsable ingresa con `clave`. Devuelve el folio y cómo se muestran las personas.
 */
export function prepararEntregaDePrueba(sufijo: string, clave: string, correo: string) {
  const folio = preparar(['entrega', sufijo, clave, correo]).trim();
  const unidad = `EU-${sufijo}`;
  return {
    folio,
    quienEntrega: `Encargada ${sufijo} · ${unidad}`,
    nombreDeQuienEntrega: `Encargada ${sufijo}`,
    nombreDelResponsable: `Responsable ${sufijo}`,
    correoDelResponsable: `responsable-entrega-${sufijo.toLowerCase()}@ejemplo.cl`,
    tarjeta: (numero: number) => `E2R-${sufijo}-${String(numero).padStart(2, '0')}`,
  };
}

/**
 * Personas propias de la prueba de soporte (T10.1): quien registra tickets, en una unidad propia bajo
 * el Biobío, y una persona de soporte con alcance en el Biobío. Las dos ingresan con `clave`.
 */
export function prepararSoporteDePrueba(sufijo: string, clave: string) {
  preparar(['soporte', sufijo, clave]);
  return {
    correoDeQuienRegistra: `registra-${sufijo.toLowerCase()}@ejemplo.cl`,
    nombreDeQuienRegistra: `Registra ${sufijo}`,
    correoDeSoporte: `soporte-${sufijo.toLowerCase()}@ejemplo.cl`,
    nombreDeSoporte: `Soporte ${sufijo}`,
    unidad: `SU-${sufijo} · Unidad de soporte ${sufijo}`,
  };
}

/** Registra con el servicio de la plataforma, a nombre de la cuenta, un ticket de nivel Medio u otro. */
export function registrarTicketDePrueba(
  correo: string,
  titulo: string,
  nivel: 'CRITICO' | 'ALTO' | 'MEDIO' | 'BAJO' = 'MEDIO',
): string {
  return preparar(['ticket', correo, titulo, nivel]).trim();
}

/** Un día sin feriado desde el 1 de enero de `anio`, «aaaa-mm-dd», para agregarlo (T10.2). */
export function diaSinFeriado(anio: number): string {
  return preparar(['feriado-libre', String(anio)]).trim();
}

/** Deja el caso C-15, el ticket `TKT-DEMO-0001` «En atención» (docs/09-datos-demo.md), si no existe. */
export function prepararTicketDemo(): void {
  preparar(['ticket-demo']);
}

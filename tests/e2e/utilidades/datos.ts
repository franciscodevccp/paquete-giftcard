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

/** Asigna a la cuenta un rol de sistema, con alcance nacional o sobre la unidad de ese código. */
export function asignarRolDePrueba(correo: string, rol: string, codigoDeUnidad?: string): void {
  preparar(['rol', correo, rol, ...(codigoDeUnidad ? [codigoDeUnidad] : [])]);
}

/**
 * La tarjeta `E2D-<sufijo>`, Disponible en el Biobío, propia de la prueba del almacén de documentos
 * (T4.1). Devuelve su id y los de los tipos documentales «Boleta» y «Factura».
 */
export function prepararDocumentosDePrueba(sufijo: string): {
  tarjetaId: string;
  boleta: string;
  factura: string;
} {
  return JSON.parse(preparar(['documentos', sufijo])) as {
    tarjetaId: string;
    boleta: string;
    factura: string;
  };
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
 * Unidad con un centro de responsabilidad, una encargada y cuatro tarjetas de $10.000, $20.000,
 * $30.000 y $40.000, propias de la prueba de los reportes (T9.2): la 3 y la 4 quedan asignadas a la
 * encargada. La cuenta `correo` recibe el rol «Auditor» solo sobre esa unidad, así que los reportes
 * le muestran solo lo de la prueba. Devuelve el folio y cómo se muestran la unidad y las personas.
 */
export function prepararReportesDePrueba(sufijo: string, correo: string) {
  const folio = preparar(['reportes', sufijo, correo]).trim();
  const unidad = `RP-${sufijo}`;
  return {
    folio,
    unidad: `${unidad} · Unidad de reportes ${sufijo}`,
    centro: `CP-${sufijo} · Centro de reportes ${sufijo}`,
    encargada: `Encargada reportes ${sufijo}`,
    tarjeta: (numero: number) => `E2P-${sufijo}-${String(numero).padStart(2, '0')}`,
  };
}

/**
 * Prepara la prueba de las alertas (T7.2): una unidad bajo el Biobío con una tarjeta que vence en 10
 * días, entregada hoy a la responsable, y el motor de alertas ya corrió. La responsable ingresa con
 * `clave` y tiene una notificación sin leer, la de «Tarjeta por vencer».
 */
export function prepararAlertasDePrueba(sufijo: string, clave: string) {
  const tarjeta = preparar(['alertas', sufijo, clave]).trim();
  return {
    tarjeta,
    correoDeLaResponsable: `responsable-alertas-${sufijo.toLowerCase()}@ejemplo.cl`,
    unidad: `AL-${sufijo} · Unidad de alertas ${sufijo}`,
    alerta: `Tarjeta por vencer: ${tarjeta}`,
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

/** El primer mes sin informe de disponibilidad desde enero de `anio`, «aaaa-mm» (T10.3). */
export function mesSinInforme(anio: number): string {
  return preparar(['mes-sin-informe', String(anio)]).trim();
}

/** Un aviso de mantención autorizado y en curso, a nombre de la cuenta (T10.3). Devuelve su id. */
export function prepararAvisoEnCurso(correo: string, titulo: string): string {
  return preparar(['aviso-en-curso', correo, titulo]).trim();
}

/** Saca de la franja el aviso con ese título, si sigue vigente: lo cancela o lo finaliza (T10.3). */
export function retirarAvisoDePrueba(correo: string, titulo: string): void {
  preparar(['retirar-aviso', correo, titulo]);
}

/**
 * Prepara la prueba de la rendición de gastos (T4.2): una unidad bajo el Biobío con una tarjeta de
 * $50.000 entregada hoy a la responsable, que ingresa con `clave` («Responsable de rendición»).
 */
export function prepararRendicionDePrueba(sufijo: string, clave: string) {
  const tarjeta = preparar(['rendicion', sufijo, clave]).trim();
  return {
    tarjeta,
    correoDeLaResponsable: `responsable-rendiciones-${sufijo.toLowerCase()}@ejemplo.cl`,
    nombreDeLaResponsable: `Responsable de rendiciones ${sufijo}`,
  };
}

/**
 * Prepara la prueba de los respaldos (T4.3): lo de la rendición de gastos y, a nombre de la
 * responsable, su rendición en borrador con un gasto de hoy de $18.990 («Colaciones para la salida
 * al parque», con boleta).
 */
export function prepararRespaldosDePrueba(sufijo: string, clave: string) {
  const creados = JSON.parse(preparar(['respaldos', sufijo, clave])) as {
    tarjeta: string;
    rendicionId: string;
    folio: string;
    gastoId: string;
  };
  return {
    ...creados,
    correoDeLaResponsable: `responsable-rendiciones-${sufijo.toLowerCase()}@ejemplo.cl`,
    nombreDeLaResponsable: `Responsable de rendiciones ${sufijo}`,
  };
}

/**
 * Prepara la prueba de los gastos de la tarjeta (T4.5): lo de la rendición de gastos y, a nombre de
 * la responsable, una rendición anulada con un gasto de $12.500 («Almuerzo de la salida al museo») y
 * otra en borrador con uno de $18.990 («Colaciones para la salida al parque»).
 */
export function prepararGastosDeTarjetaDePrueba(sufijo: string, clave: string) {
  const creados = JSON.parse(preparar(['gastos-de-tarjeta', sufijo, clave])) as {
    tarjetaId: string;
    tarjeta: string;
    anulada: string;
    borrador: string;
  };
  return {
    ...creados,
    correoDeLaResponsable: `responsable-rendiciones-${sufijo.toLowerCase()}@ejemplo.cl`,
  };
}

/**
 * La tarjeta `E2Y-<sufijo>` de una unidad propia de la prueba bajo el Biobío, asignada por la cuenta
 * con el servicio real y con el comprobante de su asignación ya generado, para el repositorio de
 * documentos (T8.1). Devuelve los datos de la tarjeta y de la asignación y el id del tipo «Boleta».
 */
export function prepararRepositorioDePrueba(
  sufijo: string,
  correo: string,
): {
  tarjetaId: string;
  identificador: string;
  asignacionId: string;
  folio: string;
  boleta: string;
} {
  return JSON.parse(preparar(['repositorio', sufijo, correo])) as {
    tarjetaId: string;
    identificador: string;
    asignacionId: string;
    folio: string;
    boleta: string;
  };
}

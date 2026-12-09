import { leerFechaYHoraDeChile } from '@/lib/fechas';
import { formatearFechaHora } from '@/lib/formato';
import {
  DIAS_MAXIMOS_DE_ANTICIPACION,
  estadoDelAviso,
  HORAS_MAXIMAS_DE_MANTENCION,
  mensajeDeJustificacion,
  quedaFueraDePlazo,
  type EntradaDeAutorizacion,
  type EntradaDeAviso,
  type EntradaDeCancelacion,
  type EntradaDeFinalizacion,
  type EstadoDeAviso,
  type FechasDelAviso,
} from '@/lib/mantenciones';
import type { ClienteDeTransaccion, ContextoDeServicio } from '@/server/acciones/cliente';
import { inicioDelPlazo } from '@/server/dias-habiles';
import {
  ErrorDeConflicto,
  ErrorDeNegocio,
  ErrorDeValidacion,
  ErrorNoEncontrado,
} from '@/server/errores';
import { exigirPermisoNacional } from '@/server/permisos/verificar';
import { calendarioDeAtencion } from '@/server/servicios/niveles-de-servicio';

/**
 * Avisos de mantención (K.16, K.17; RN-122 y RN-123; supuestos de T10.3 en
 * docs/05-reglas-de-negocio.md, sección 9). Valen para toda la institución: publicarlos,
 * autorizarlos, cancelarlos y finalizarlos exige `soporte.publicar_avisos` de alcance nacional. La
 * ventana avisada no cambia: para moverla, se cancela el aviso y se publica otro.
 */

const PERMISO = 'soporte.publicar_avisos';
const UNA_HORA = 60 * 60 * 1000;

const NO_EXISTE_EN_CHILE =
  'Indique una fecha y hora que exista en Chile: el cambio de hora de septiembre se salta una hora.';

/** ¿La ventana toca el horario de atención de soporte, de lunes a viernes y sin feriados? (K.17) */
export async function tocaElHorarioLaboral(
  tx: ClienteDeTransaccion,
  inicio: Date,
  fin: Date,
): Promise<boolean> {
  return inicioDelPlazo(inicio, await calendarioDeAtencion(tx, inicio)) < fin;
}

function ventana(inicio: Date, fin: Date): string {
  return `del ${formatearFechaHora(inicio)} al ${formatearFechaHora(fin)}`;
}

/** La ventana del aviso, revisada contra el momento de publicarlo. */
function ventanaDelAviso(entrada: EntradaDeAviso, ahora: Date): { inicio: Date; fin: Date } {
  const inicio = leerFechaYHoraDeChile(entrada.inicio);
  const fin = leerFechaYHoraDeChile(entrada.fin);
  const errores: Record<string, string[]> = {};
  if (!inicio) errores.inicio = [NO_EXISTE_EN_CHILE];
  else if (inicio <= ahora) errores.inicio = ['El inicio debe ser posterior a este momento.'];
  else if (inicio.getTime() > ahora.getTime() + DIAS_MAXIMOS_DE_ANTICIPACION * 24 * UNA_HORA) {
    errores.inicio = ['El inicio puede estar hasta un año adelante.'];
  }
  if (!fin) errores.fin = [NO_EXISTE_EN_CHILE];
  else if (inicio && fin <= inicio) errores.fin = ['El fin debe ser posterior al inicio.'];
  else if (inicio && fin.getTime() - inicio.getTime() > HORAS_MAXIMAS_DE_MANTENCION * UNA_HORA) {
    errores.fin = ['La mantención puede durar hasta 72 horas. Avise una más larga por partes.'];
  }
  if (!inicio || !fin || Object.keys(errores).length > 0) throw new ErrorDeValidacion(errores);
  return { inicio, fin };
}

/**
 * «Publicar aviso» (K.16, K.17; RN-122). Con menos de 48 horas de anticipación queda «Fuera de
 * plazo», y si la ventana toca el horario laboral queda marcado: en los dos casos, la justificación
 * es la constancia que pide K.16 y es obligatoria.
 */
export async function publicarAviso(
  entrada: EntradaDeAviso,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  const ahora = new Date();
  const { inicio, fin } = ventanaDelAviso(entrada, ahora);
  const fueraDePlazo = quedaFueraDePlazo(inicio, ahora);
  const enHorarioLaboral = await tocaElHorarioLaboral(ctx.tx, inicio, fin);
  if ((fueraDePlazo || enHorarioLaboral) && !entrada.justificacion) {
    throw new ErrorDeValidacion({
      justificacion: [mensajeDeJustificacion(fueraDePlazo, enHorarioLaboral)],
    });
  }

  const { id } = await ctx.tx.avisoMantencion.create({
    data: {
      titulo: entrada.titulo,
      mensaje: entrada.mensaje,
      inicio,
      fin,
      publicadoEn: ahora,
      publicadoPorId: ctx.usuario.id,
      fueraDePlazo,
      enHorarioLaboral,
      justificacion: entrada.justificacion ?? null,
      autorizadaPor: entrada.autorizadaPor ?? null,
      autorizacionRegistradaEn: entrada.autorizadaPor ? ahora : null,
    },
    select: { id: true },
  });
  ctx.anotarEvento({
    descripcion: `Publicó el aviso de mantención «${entrada.titulo}», ${ventana(inicio, fin)}${fueraDePlazo ? ', fuera de plazo' : ''}`,
    entidadTipo: 'AvisoMantencion',
    entidadId: id,
    entidadFolio: entrada.titulo,
    datosDespues: {
      titulo: entrada.titulo,
      inicio,
      fin,
      fueraDePlazo,
      enHorarioLaboral,
      ...(entrada.justificacion ? { justificacion: entrada.justificacion } : {}),
      ...(entrada.autorizadaPor ? { autorizadaPor: entrada.autorizadaPor } : {}),
    },
  });
  return { id };
}

type AvisoParaCambiar = FechasDelAviso & {
  id: string;
  titulo: string;
  autorizadaPor: string | null;
};

async function avisoParaCambiar(tx: ClienteDeTransaccion, id: string): Promise<AvisoParaCambiar> {
  const aviso = await tx.avisoMantencion.findUnique({
    where: { id },
    select: {
      id: true,
      titulo: true,
      inicio: true,
      fin: true,
      finalizadaEn: true,
      canceladoEn: true,
      autorizadaPor: true,
    },
  });
  if (!aviso) throw new ErrorNoEncontrado(`Aviso de mantención ${id} inexistente`);
  return aviso;
}

const SITUACION: Record<EstadoDeAviso, string> = {
  PROGRAMADO: 'La mantención todavía no empieza.',
  EN_CURSO: 'La mantención ya empezó.',
  FINALIZADO: 'La mantención ya terminó.',
  CANCELADO: 'El aviso está cancelado.',
};

/** Exige el estado que admite la acción; si no, dice en qué estado está el aviso y la regla. */
function exigirEstado(
  aviso: AvisoParaCambiar,
  ahora: Date,
  esperado: EstadoDeAviso,
  regla: string,
): void {
  const estado = estadoDelAviso(aviso, ahora);
  if (estado !== esperado) throw new ErrorDeNegocio(`${SITUACION[estado]} ${regla}`);
}

function conflicto(aviso: AvisoParaCambiar, version: number): ErrorDeConflicto {
  return new ErrorDeConflicto(`Aviso de mantención ${aviso.id}, versión ${version}`);
}

/** «Registrar autorización»: quién autorizó la mantención en el Servicio, antes de su inicio. */
export async function registrarAutorizacion(
  entrada: EntradaDeAutorizacion,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  const aviso = await avisoParaCambiar(ctx.tx, entrada.id);
  const ahora = new Date();
  exigirEstado(aviso, ahora, 'PROGRAMADO', 'La autorización se registra antes del inicio.');
  if (aviso.autorizadaPor !== null) {
    throw new ErrorDeNegocio('La mantención ya tiene su autorización registrada.');
  }
  const { count } = await ctx.tx.avisoMantencion.updateMany({
    where: { id: aviso.id, version: entrada.version, autorizadaPor: null },
    data: {
      autorizadaPor: entrada.autorizadaPor,
      autorizacionRegistradaEn: ahora,
      version: { increment: 1 },
      actualizadoEn: ahora,
    },
  });
  if (count === 0) throw conflicto(aviso, entrada.version);
  ctx.anotarEvento({
    descripcion: `Registró la autorización del aviso de mantención «${aviso.titulo}»`,
    entidadTipo: 'AvisoMantencion',
    entidadId: aviso.id,
    entidadFolio: aviso.titulo,
    datosDespues: { autorizadaPor: entrada.autorizadaPor },
  });
  return { id: aviso.id };
}

/** «Cancelar aviso»: una mantención programada que no se hará, con su motivo. */
export async function cancelarAviso(
  entrada: EntradaDeCancelacion,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  const aviso = await avisoParaCambiar(ctx.tx, entrada.id);
  const ahora = new Date();
  exigirEstado(aviso, ahora, 'PROGRAMADO', 'Solo se cancela una mantención antes de su inicio.');
  const { count } = await ctx.tx.avisoMantencion.updateMany({
    where: { id: aviso.id, version: entrada.version, canceladoEn: null, finalizadaEn: null },
    data: {
      canceladoEn: ahora,
      motivoCancelacion: entrada.motivo,
      version: { increment: 1 },
      actualizadoEn: ahora,
    },
  });
  if (count === 0) throw conflicto(aviso, entrada.version);
  ctx.anotarEvento({
    descripcion: `Canceló el aviso de mantención «${aviso.titulo}»`,
    entidadTipo: 'AvisoMantencion',
    entidadId: aviso.id,
    entidadFolio: aviso.titulo,
    datosAntes: { estado: 'Programada' },
    datosDespues: { estado: 'Cancelada', motivo: entrada.motivo },
  });
  return { id: aviso.id };
}

/** «Finalizar mantención»: terminó antes del fin avisado. Desde ahí deja de contar como mantención. */
export async function finalizarMantencion(
  entrada: EntradaDeFinalizacion,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  const aviso = await avisoParaCambiar(ctx.tx, entrada.id);
  const ahora = new Date();
  exigirEstado(aviso, ahora, 'EN_CURSO', 'Solo se finaliza una mantención en curso.');
  const { count } = await ctx.tx.avisoMantencion.updateMany({
    where: { id: aviso.id, version: entrada.version, canceladoEn: null, finalizadaEn: null },
    data: { finalizadaEn: ahora, version: { increment: 1 }, actualizadoEn: ahora },
  });
  if (count === 0) throw conflicto(aviso, entrada.version);
  ctx.anotarEvento({
    descripcion: `Finalizó la mantención «${aviso.titulo}»`,
    entidadTipo: 'AvisoMantencion',
    entidadId: aviso.id,
    entidadFolio: aviso.titulo,
    datosAntes: { estado: 'En curso' },
    datosDespues: { estado: 'Finalizada', finalizadaEn: ahora },
  });
  return { id: aviso.id };
}

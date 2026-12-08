import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
} from '@/server/acciones/cliente';
import { accionesDeAsignaciones } from '@/server/acciones/definiciones/asignaciones';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { db } from '@/server/db';
import type { ResultadoDeAccion } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';

/**
 * Asignaciones de las pruebas de otras tareas que necesitan una tarjeta asignada (T3.2): se hacen
 * con el servicio real, el cliente de acciones y la bitácora de la aplicación, a nombre de `persona`
 * con alcance nacional. El centro de responsabilidad es uno de prueba en la unidad que custodia las
 * tarjetas, así que la custodia no cambia, y la responsable es la misma persona: su unidad principal
 * debe ser la Dirección Nacional, superior a todas.
 */

type Persona = { id: string; nombre: string };

const PERMISOS: ClaveDePermiso[] = ['asignaciones.crear', 'asignaciones.anular'];

function accionesComo(persona: Persona) {
  const usuario: ContextoDeUsuario = {
    id: persona.id,
    nombre: persona.nombre,
    rol: 'Rol de prueba',
    permisos: new Set(PERMISOS),
    alcances: new Map(PERMISOS.map((permiso) => [permiso, ['/nac/']])),
  };
  const definirAccion = crearClienteDeAcciones({
    obtenerSesion: () => Promise.resolve(usuario),
    obtenerOrigen: () =>
      Promise.resolve({ ip: '203.0.113.7', agenteUsuario: 'Navegador de prueba' }),
    bitacora: bitacoraDeLaAplicacion,
    enTransaccion: transaccionDeLaAplicacion,
    registro: crearRegistro({ nivel: 'silent' }),
    exigirLimite: () => Promise.resolve(),
  });
  return {
    asignar: definirAccion(accionesDeAsignaciones.crearAsignacion),
    anular: definirAccion(accionesDeAsignaciones.anularAsignacion),
  };
}

function datos<T>(resultado: ResultadoDeAccion<T>): T {
  if (!resultado.ok) {
    throw new Error(`Acción rechazada: ${resultado.error.tipo} ${JSON.stringify(resultado.error)}`);
  }
  return resultado.datos;
}

/** Un valor de catálogo por su código. */
async function valor(clave: string, codigo: string): Promise<string> {
  const fila = await db.itemCatalogo.findFirstOrThrow({
    where: { catalogo: { clave }, codigo },
    select: { id: true },
  });
  return fila.id;
}

/** El centro de responsabilidad de prueba de la unidad, creado la primera vez que se pide. */
async function centroDePrueba(unidadId: string): Promise<string> {
  const unidad = await db.unidadOrganizacional.findUniqueOrThrow({
    where: { id: unidadId },
    select: { codigo: true },
  });
  const codigo = `CR-PRUEBA-${unidad.codigo}`;
  const existente = await db.centroResponsabilidad.findUnique({
    where: { codigo },
    select: { id: true },
  });
  if (existente) return existente.id;
  const { id } = await db.centroResponsabilidad.create({
    data: { codigo, nombre: `Centro de prueba de ${unidad.codigo}`, unidadId },
    select: { id: true },
  });
  return id;
}

/**
 * Asigna las tarjetas, Disponibles y de una misma unidad, con la finalidad «Alimentación» y sin
 * beneficiarios. Devuelve la asignación con su folio y su versión.
 */
export async function asignarDePrueba(
  persona: Persona,
  tarjetaIds: readonly string[],
): Promise<{ id: string; folio: string; version: number }> {
  const [primera] = tarjetaIds;
  if (!primera) throw new Error('Faltan las tarjetas de la asignación');
  const { unidadCustodiaId } = await db.tarjeta.findUniqueOrThrow({
    where: { id: primera },
    select: { unidadCustodiaId: true },
  });
  const { id, folio } = datos(
    await accionesComo(persona).asignar({
      tarjetas: tarjetaIds.map((tarjetaId) => ({ tarjetaId, beneficiario: '' })),
      centroId: await centroDePrueba(unidadCustodiaId),
      responsableId: persona.id,
      finalidadId: await valor('FINALIDAD_ASIGNACION', 'ALIMENTACION'),
      finalidadDetalle: '',
    }),
  );
  return { id, folio, version: 0 };
}

/** Anula la asignación con el motivo «Error en la asignación»: sus tarjetas vuelven a Disponible. */
export async function anularAsignacionDePrueba(
  persona: Persona,
  asignacion: { id: string; version: number },
): Promise<void> {
  datos(
    await accionesComo(persona).anular({
      asignacionId: asignacion.id,
      version: asignacion.version,
      motivoId: await valor('MOTIVO_ANULACION_ASIGNACION', 'ERROR_EN_LA_ASIGNACION'),
      detalle: '',
    }),
  );
}

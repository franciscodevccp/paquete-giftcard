import { Prisma } from '@/generated/prisma/client';
import type { EdicionDeEstado, EdicionDeTransiciones } from '@/lib/configuracion';
import {
  NOMBRES_DE_ENTIDAD,
  NOMBRES_DE_TONO,
  type EntidadConEstado,
  type TonoDeEstado,
} from '@/lib/estados';
import type { ContextoDeServicio } from '@/server/acciones/cliente';
import { etiquetaInicial } from '@/server/configuracion/estados';
import {
  ErrorDeConflicto,
  ErrorDeNegocio,
  ErrorDeValidacion,
  ErrorNoEncontrado,
} from '@/server/errores';
import { exigirPermisoNacional } from '@/server/permisos/verificar';

/**
 * Estados y transiciones (L.4, C.8; docs/04-modelo-de-datos.md, sección 10, y
 * docs/05-reglas-de-negocio.md, sección 1.2). El administrador cambia la etiqueta, el color y la
 * descripción de cada estado, y habilita o deshabilita las transiciones manuales de la tarjeta o
 * decide si exigen motivo. Valen para toda la institución: exigen `admin.catalogos` con alcance
 * nacional. Los códigos y las transiciones los define el código; nada se borra.
 */

const PERMISO = 'admin.catalogos';

const ETIQUETA_REPETIDA = 'Otro estado de la misma entidad ya usa esta etiqueta.';

function nombreDeEntidad(entidad: string): string {
  return NOMBRES_DE_ENTIDAD[entidad as EntidadConEstado] ?? entidad;
}

function nombreDeTono(color: string): string {
  return NOMBRES_DE_TONO[color as TonoDeEstado] ?? color;
}

function esEtiquetaRepetida(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    JSON.stringify(error.meta ?? {}).includes('etiqueta')
  );
}

export async function editarEstado(
  entrada: EdicionDeEstado,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  const estado = await ctx.tx.estadoConfig.findUnique({ where: { id: entrada.id } });
  if (!estado) throw new ErrorNoEncontrado(`Estado ${entrada.id} inexistente`);

  const antes: Record<string, string> = {};
  const despues: Record<string, string> = {};
  if (entrada.etiqueta !== estado.etiqueta) {
    const otro = await ctx.tx.estadoConfig.findFirst({
      where: {
        entidad: estado.entidad,
        etiqueta: { equals: entrada.etiqueta, mode: 'insensitive' },
        id: { not: estado.id },
      },
      select: { id: true },
    });
    if (otro) throw new ErrorDeValidacion({ etiqueta: [ETIQUETA_REPETIDA] });
    antes.etiqueta = estado.etiqueta;
    despues.etiqueta = entrada.etiqueta;
  }
  if (entrada.color !== estado.color) {
    antes.color = nombreDeTono(estado.color);
    despues.color = nombreDeTono(entrada.color);
  }
  if (entrada.descripcion !== estado.descripcion) {
    antes.descripcion = estado.descripcion;
    despues.descripcion = entrada.descripcion;
  }
  if (Object.keys(despues).length === 0) return { id: estado.id };

  let count: number;
  try {
    ({ count } = await ctx.tx.estadoConfig.updateMany({
      where: { id: estado.id, version: entrada.version },
      data: {
        etiqueta: entrada.etiqueta,
        color: entrada.color,
        descripcion: entrada.descripcion,
        version: { increment: 1 },
        actualizadoPorId: ctx.usuario.id,
        actualizadoEn: new Date(),
      },
    }));
  } catch (error) {
    if (esEtiquetaRepetida(error)) throw new ErrorDeValidacion({ etiqueta: [ETIQUETA_REPETIDA] });
    throw error;
  }
  if (count === 0) throw new ErrorDeConflicto(`Estado ${estado.id}, versión ${entrada.version}`);

  ctx.anotarEvento({
    descripcion: `Editó el estado de ${nombreDeEntidad(estado.entidad).toLowerCase()} «${entrada.etiqueta}»`,
    entidadTipo: 'EstadoConfig',
    entidadId: estado.id,
    entidadFolio: `${estado.entidad} · ${estado.codigo}`,
    datosAntes: antes,
    datosDespues: despues,
  });
  return { id: estado.id };
}

/**
 * Guarda las transiciones de la tarjeta, que se editan juntas. Solo cambian las que el administrador
 * tocó, cada una con su versión: si otra persona cambió alguna, no se guarda ninguna. Una transición
 * automática no se edita, y una que exige motivo por regla lo exige siempre.
 */
export async function editarTransiciones(
  entrada: EdicionDeTransiciones,
  ctx: ContextoDeServicio,
): Promise<{ cambios: number }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  const ids = entrada.transiciones.map(({ id }) => id);
  if (new Set(ids).size !== ids.length) {
    throw new ErrorDeValidacion({
      transiciones: ['Hay transiciones repetidas. Recargue la página e intente de nuevo.'],
    });
  }
  const actuales = new Map(
    (await ctx.tx.transicionConfig.findMany({ where: { id: { in: ids } } })).map((transicion) => [
      transicion.id,
      transicion,
    ]),
  );
  if (actuales.size !== ids.length) throw new ErrorNoEncontrado('Transición inexistente');

  const etiquetas = new Map(
    (
      await ctx.tx.estadoConfig.findMany({
        where: { entidad: 'TARJETA' },
        select: { codigo: true, etiqueta: true },
      })
    ).map(({ codigo, etiqueta }) => [codigo, etiqueta]),
  );
  const etiqueta = (codigo: string) => etiquetas.get(codigo) ?? etiquetaInicial('TARJETA', codigo);

  const ahora = new Date();
  let cambios = 0;
  for (const pedida of entrada.transiciones) {
    const actual = actuales.get(pedida.id);
    if (!actual) continue;
    const cambiaHabilitada = pedida.activa !== actual.activa;
    const cambiaMotivo = pedida.requiereMotivo !== actual.requiereMotivo;
    if (!cambiaHabilitada && !cambiaMotivo) continue;
    const nombre = `${actual.regla}, de «${etiqueta(actual.desde)}» a «${etiqueta(actual.hacia)}»`;
    if (actual.automatica) {
      throw new ErrorDeNegocio(
        `La transición ${nombre} la hace la plataforma: siempre está habilitada y no se edita.`,
      );
    }
    if (actual.motivoObligatorio && !pedida.requiereMotivo) {
      throw new ErrorDeNegocio(`La regla de la transición ${nombre} exige motivo siempre.`);
    }

    const { count } = await ctx.tx.transicionConfig.updateMany({
      where: { id: actual.id, version: pedida.version },
      data: {
        activa: pedida.activa,
        requiereMotivo: pedida.requiereMotivo,
        version: { increment: 1 },
        actualizadoPorId: ctx.usuario.id,
        actualizadoEn: ahora,
      },
    });
    if (count === 0)
      throw new ErrorDeConflicto(`Transición ${actual.id}, versión ${pedida.version}`);

    ctx.anotarEvento({
      descripcion: `Editó la transición de la tarjeta ${nombre}`,
      entidadTipo: 'TransicionConfig',
      entidadId: actual.id,
      entidadFolio: `${actual.regla} · ${actual.desde} → ${actual.hacia}`,
      datosAntes: {
        ...(cambiaHabilitada ? { habilitada: actual.activa } : {}),
        ...(cambiaMotivo ? { exigeMotivo: actual.requiereMotivo } : {}),
      },
      datosDespues: {
        ...(cambiaHabilitada ? { habilitada: pedida.activa } : {}),
        ...(cambiaMotivo ? { exigeMotivo: pedida.requiereMotivo } : {}),
      },
    });
    cambios += 1;
  }
  return { cambios };
}

import type { Prisma } from '@/generated/prisma/client';
import { ENTIDADES_CON_ESTADO } from '@/lib/estados';
import type { ClienteDeTransaccion, EventoDeBitacora } from '@/server/acciones/cliente';
import { sincronizarReglasDeAlerta } from '@/server/alertas/reglas';
import { eventoDeLaPlataforma, registrarEnBitacora } from '@/server/auditoria/bitacora';

import { CATALOGOS, PASO_DE_ORDEN } from './catalogos';
import { ESTADOS_INICIALES, etiquetaInicial, TRANSICIONES_DE_TARJETA } from './estados';
import { FERIADOS_INICIALES, NIVELES_DE_SERVICIO_INICIALES } from './niveles-de-servicio';
import { CLAVES_DE_PARAMETRO, PARAMETROS } from './parametros';

/**
 * Copia a la base los catálogos, estados, transiciones y parámetros que define el código (L.1, L.4;
 * docs/04-modelo-de-datos.md, sección 10), y desde T10.2 la tabla de niveles de servicio y los
 * feriados iniciales (K.8, K.10 a K.13). La llaman el servidor al iniciar y la semilla, dentro de
 * una transacción. Agrega lo que falta y no pisa lo que cambió el administrador: los valores de
 * catálogo, las etiquetas y colores de los estados, si una transición manual está habilitada y el
 * valor de cada parámetro. Sí actualiza lo que es del código. Ninguna fila se borra. Desde T7.1 crea
 * también las reglas de alerta que faltan (`src/server/alertas/reglas.ts`), sin tocar las que existen.
 *
 * Solo repone un campo del administrador cuando una regla del código lo exige: un valor que la
 * plataforma usa queda activo, una transición automática queda habilitada y una con motivo
 * obligatorio lo exige. Cada reposición sube la versión de la fila y queda en la bitácora como evento
 * de la plataforma, en la misma transacción (B.4).
 *
 * Correrla dos veces, o en dos procesos a la vez, no repite nada: las inserciones omiten las filas
 * que ya existen, y una reposición se hace solo si la fila sigue como se leyó.
 */

export type ResultadoDeSincronizacion = { creados: number; actualizados: number };

export async function sincronizarConfiguracion(
  tx: ClienteDeTransaccion,
): Promise<ResultadoDeSincronizacion> {
  const eventos: EventoDeBitacora[] = [];
  const resultados = [
    await sincronizarCatalogos(tx),
    await sincronizarValores(tx, eventos),
    await sincronizarParametros(tx),
    await sincronizarEstados(tx),
    await sincronizarTransiciones(tx, eventos),
    // Las reglas de alerta (T7.1, RN-95): se crean las que faltan, con sus roles destinatarios.
    await sincronizarReglasDeAlerta(tx),
    await sincronizarNivelesDeServicio(tx),
  ];
  await registrarEnBitacora(tx, eventos);
  return {
    creados: resultados.reduce((suma, { creados }) => suma + creados, 0),
    actualizados: resultados.reduce((suma, { actualizados }) => suma + actualizados, 0),
  };
}

/** El nombre y la descripción de cada catálogo son del código. */
async function sincronizarCatalogos(tx: ClienteDeTransaccion): Promise<ResultadoDeSincronizacion> {
  const existentes = new Map(
    (await tx.catalogo.findMany({ select: { clave: true, nombre: true, descripcion: true } })).map(
      (catalogo) => [catalogo.clave, catalogo],
    ),
  );
  let actualizados = 0;
  for (const { clave, nombre, descripcion } of CATALOGOS) {
    const existente = existentes.get(clave);
    if (existente && (existente.nombre !== nombre || existente.descripcion !== descripcion)) {
      await tx.catalogo.update({ where: { clave }, data: { nombre, descripcion } });
      actualizados += 1;
    }
  }
  const nuevos = CATALOGOS.filter(({ clave }) => !existentes.has(clave)).map(
    ({ clave, nombre, descripcion }) => ({ clave, nombre, descripcion }),
  );
  const { count } =
    nuevos.length > 0
      ? await tx.catalogo.createMany({ data: nuevos, skipDuplicates: true })
      : { count: 0 };
  return { creados: count, actualizados };
}

/**
 * Agrega los valores iniciales que faltan. Un valor que el administrador renombró, ordenó o desactivó
 * no se toca. Lo único del código es si la plataforma usa el valor (`esSistema`): un valor que pasa a
 * usarse queda además activo, y si el administrador lo había desactivado, se reactiva y queda en la
 * bitácora.
 */
async function sincronizarValores(
  tx: ClienteDeTransaccion,
  eventos: EventoDeBitacora[],
): Promise<ResultadoDeSincronizacion> {
  const catalogos = new Map(
    (
      await tx.catalogo.findMany({
        where: { clave: { in: CATALOGOS.map(({ clave }) => clave) } },
        select: { id: true, clave: true },
      })
    ).map(({ clave, id }) => [clave, id]),
  );
  const existentes = await tx.itemCatalogo.findMany({
    where: { catalogoId: { in: [...catalogos.values()] } },
    select: {
      id: true,
      catalogoId: true,
      codigo: true,
      nombre: true,
      esSistema: true,
      activo: true,
    },
  });
  const porClave = new Map(
    existentes.map((valor) => [`${valor.catalogoId}:${valor.codigo}`, valor]),
  );

  const nuevos: Prisma.ItemCatalogoCreateManyInput[] = [];
  const delSistema = new Set<string>();
  let actualizados = 0;
  for (const catalogo of CATALOGOS) {
    const catalogoId = catalogos.get(catalogo.clave);
    if (!catalogoId) continue;
    const valores: readonly {
      codigo: string;
      nombre: string;
      esSistema?: true;
      estado?: string;
    }[] = catalogo.valores;
    for (const [indice, valor] of valores.entries()) {
      const esSistema = valor.esSistema === true;
      if (esSistema) delSistema.add(`${catalogoId}:${valor.codigo}`);
      const existente = porClave.get(`${catalogoId}:${valor.codigo}`);
      if (!existente) {
        nuevos.push({
          catalogoId,
          codigo: valor.codigo,
          nombre: valor.nombre,
          orden: (indice + 1) * PASO_DE_ORDEN,
          esSistema,
          ...(valor.estado ? { datos: { estado: valor.estado } } : {}),
        });
        continue;
      }
      if (!esSistema || existente.esSistema) continue;

      await tx.itemCatalogo.update({ where: { id: existente.id }, data: { esSistema: true } });
      actualizados += 1;
      if (existente.activo) continue;
      // Solo si sigue desactivado: otro proceso que copia a la vez no lo repite.
      const { count } = await tx.itemCatalogo.updateMany({
        where: { id: existente.id, activo: false },
        data: { activo: true, version: { increment: 1 } },
      });
      if (count === 0) continue;
      eventos.push(
        eventoDeLaPlataforma('catalogos', 'CAMBIO_ESTADO', {
          descripcion: `La plataforma reactivó el valor «${existente.nombre}» del catálogo «${catalogo.nombre}»: lo usa y no se desactiva`,
          entidadTipo: 'ItemCatalogo',
          entidadId: existente.id,
          entidadFolio: `${catalogo.clave} · ${existente.codigo}`,
          datosAntes: { activo: false },
          datosDespues: { activo: true },
        }),
      );
    }
  }
  // Un valor que la plataforma dejó de usar vuelve a ser como cualquier otro.
  for (const valor of existentes) {
    if (valor.esSistema && !delSistema.has(`${valor.catalogoId}:${valor.codigo}`)) {
      await tx.itemCatalogo.update({ where: { id: valor.id }, data: { esSistema: false } });
      actualizados += 1;
    }
  }
  const { count } =
    nuevos.length > 0
      ? await tx.itemCatalogo.createMany({ data: nuevos, skipDuplicates: true })
      : { count: 0 };
  return { creados: count, actualizados };
}

/** El tipo, el módulo, el nombre y la descripción son del código; el valor, del administrador. */
async function sincronizarParametros(tx: ClienteDeTransaccion): Promise<ResultadoDeSincronizacion> {
  const existentes = new Map(
    (
      await tx.parametro.findMany({
        select: { clave: true, tipo: true, modulo: true, nombre: true, descripcion: true },
      })
    ).map((parametro) => [parametro.clave, parametro]),
  );
  const nuevos: Prisma.ParametroCreateManyInput[] = [];
  let actualizados = 0;
  for (const clave of CLAVES_DE_PARAMETRO) {
    const { tipo, modulo, nombre, descripcion, inicial } = PARAMETROS[clave];
    const existente = existentes.get(clave);
    if (!existente) {
      nuevos.push({ clave, valor: inicial, tipo, modulo, nombre, descripcion });
    } else if (
      existente.tipo !== tipo ||
      existente.modulo !== modulo ||
      existente.nombre !== nombre ||
      existente.descripcion !== descripcion
    ) {
      await tx.parametro.update({
        where: { clave },
        data: { tipo, modulo, nombre, descripcion },
      });
      actualizados += 1;
    }
  }
  const { count } =
    nuevos.length > 0
      ? await tx.parametro.createMany({ data: nuevos, skipDuplicates: true })
      : { count: 0 };
  return { creados: count, actualizados };
}

/** La etiqueta, el color y la descripción de un estado son del administrador: solo se agregan. */
async function sincronizarEstados(tx: ClienteDeTransaccion): Promise<ResultadoDeSincronizacion> {
  const existentes = new Set(
    (await tx.estadoConfig.findMany({ select: { entidad: true, codigo: true } })).map(
      ({ entidad, codigo }) => `${entidad}:${codigo}`,
    ),
  );
  const nuevos = ENTIDADES_CON_ESTADO.flatMap((entidad) =>
    ESTADOS_INICIALES[entidad]
      .filter(({ codigo }) => !existentes.has(`${entidad}:${codigo}`))
      .map(({ codigo, etiqueta, color, descripcion }) => ({
        entidad,
        codigo,
        etiqueta,
        color,
        descripcion,
      })),
  );
  const { count } =
    nuevos.length > 0
      ? await tx.estadoConfig.createMany({ data: nuevos, skipDuplicates: true })
      : { count: 0 };
  return { creados: count, actualizados: 0 };
}

/**
 * La regla, la acción, el permiso y si la transición es automática o exige motivo por regla son del
 * código. Si una manual está habilitada es del administrador. Una automática está siempre
 * habilitada, y una con motivo obligatorio lo exige siempre: si el código pasa una transición a
 * cualquiera de las dos, la copia lo repone y lo deja en la bitácora.
 */
async function sincronizarTransiciones(
  tx: ClienteDeTransaccion,
  eventos: EventoDeBitacora[],
): Promise<ResultadoDeSincronizacion> {
  const existentes = new Map(
    (await tx.transicionConfig.findMany({ where: { entidad: 'TARJETA' } })).map((transicion) => [
      `${transicion.desde}:${transicion.hacia}`,
      transicion,
    ]),
  );
  const etiquetas = new Map(
    (
      await tx.estadoConfig.findMany({
        where: { entidad: 'TARJETA' },
        select: { codigo: true, etiqueta: true },
      })
    ).map(({ codigo, etiqueta }) => [codigo, etiqueta]),
  );
  const etiqueta = (codigo: string) => etiquetas.get(codigo) ?? etiquetaInicial('TARJETA', codigo);

  const nuevas: Prisma.TransicionConfigCreateManyInput[] = [];
  let actualizados = 0;
  for (const transicion of TRANSICIONES_DE_TARJETA) {
    const automatica = transicion.automatica === true;
    const motivoObligatorio = transicion.motivoObligatorio === true;
    const delCodigo = {
      regla: transicion.regla,
      accion: transicion.accion,
      permisoClave: transicion.permisoClave,
      automatica,
      motivoObligatorio,
    };
    const existente = existentes.get(`${transicion.desde}:${transicion.hacia}`);
    if (!existente) {
      nuevas.push({
        entidad: 'TARJETA',
        desde: transicion.desde,
        hacia: transicion.hacia,
        ...delCodigo,
        requiereMotivo: motivoObligatorio,
        activa: true,
      });
      continue;
    }
    const cambiaElCodigo = (Object.keys(delCodigo) as (keyof typeof delCodigo)[]).some(
      (campo) => existente[campo] !== delCodigo[campo],
    );
    const debeHabilitarse = automatica && !existente.activa;
    const debeExigirMotivo = motivoObligatorio && !existente.requiereMotivo;
    const repone = debeHabilitarse || debeExigirMotivo;
    if (!cambiaElCodigo && !repone) continue;

    // Lo del código y lo que se repone van en la misma sentencia, como piden los `CHECK` de la
    // tabla. Al reponer, solo si la fila sigue como se leyó: otro proceso que copia a la vez no lo
    // repite.
    const { count } = await tx.transicionConfig.updateMany({
      where: { id: existente.id, ...(repone ? { version: existente.version } : {}) },
      data: {
        ...delCodigo,
        ...(debeHabilitarse ? { activa: true } : {}),
        ...(debeExigirMotivo ? { requiereMotivo: true } : {}),
        ...(repone
          ? { version: { increment: 1 }, actualizadoPorId: null, actualizadoEn: new Date() }
          : {}),
      },
    });
    if (count === 0) continue;
    actualizados += 1;
    if (!repone) continue;

    const nombre = `${transicion.regla}, de «${etiqueta(transicion.desde)}» a «${etiqueta(transicion.hacia)}»`;
    eventos.push(
      eventoDeLaPlataforma('estados', 'EDITAR', {
        descripcion: debeHabilitarse
          ? `La plataforma habilitó la transición de la tarjeta ${nombre}: es automática y siempre está habilitada`
          : `La plataforma exige motivo en la transición de la tarjeta ${nombre}: su regla lo exige siempre`,
        entidadTipo: 'TransicionConfig',
        entidadId: existente.id,
        entidadFolio: `${transicion.regla} · ${transicion.desde} → ${transicion.hacia}`,
        datosAntes: {
          ...(debeHabilitarse ? { habilitada: false } : {}),
          ...(debeExigirMotivo ? { exigeMotivo: false } : {}),
        },
        datosDespues: {
          ...(debeHabilitarse ? { habilitada: true } : {}),
          ...(debeExigirMotivo ? { exigeMotivo: true } : {}),
        },
      }),
    );
  }
  const { count } =
    nuevas.length > 0
      ? await tx.transicionConfig.createMany({ data: nuevas, skipDuplicates: true })
      : { count: 0 };
  return { creados: count, actualizados };
}

/**
 * Agrega los niveles de servicio y los feriados iniciales que faltan (T10.2). Un nivel cuyos plazos
 * cambió el administrador, o un feriado que renombró o desactivó, no se toca: un feriado se reconoce
 * por su fecha, que no cambia.
 */
async function sincronizarNivelesDeServicio(
  tx: ClienteDeTransaccion,
): Promise<ResultadoDeSincronizacion> {
  const niveles = await tx.slaNivel.createMany({
    data: Object.entries(NIVELES_DE_SERVICIO_INICIALES).map(([nivel, { respuesta, solucion }]) => ({
      nivel: nivel as keyof typeof NIVELES_DE_SERVICIO_INICIALES,
      respuestaCantidad: respuesta.cantidad,
      respuestaUnidad: respuesta.unidad,
      solucionCantidad: solucion.cantidad,
      solucionUnidad: solucion.unidad,
    })),
    skipDuplicates: true,
  });
  const feriados = await tx.feriado.createMany({
    data: FERIADOS_INICIALES.map(({ fecha, nombre }) => ({
      fecha: new Date(`${fecha}T00:00:00.000Z`),
      nombre,
    })),
    skipDuplicates: true,
  });
  return { creados: niveles.count + feriados.count, actualizados: 0 };
}

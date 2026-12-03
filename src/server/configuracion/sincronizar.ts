import type { Prisma } from '@/generated/prisma/client';
import { ENTIDADES_CON_ESTADO } from '@/lib/estados';

import { CATALOGOS, PASO_DE_ORDEN } from './catalogos';
import { ESTADOS_INICIALES, TRANSICIONES_DE_TARJETA } from './estados';
import { CLAVES_DE_PARAMETRO, PARAMETROS } from './parametros';

/**
 * Copia a la base los catálogos, estados, transiciones y parámetros que define el código (L.1, L.4;
 * docs/04-modelo-de-datos.md, sección 10). La llaman el servidor al iniciar y la semilla. Agrega lo
 * que falta y nunca pisa lo que cambió el administrador: los valores de catálogo, las etiquetas y
 * colores de los estados, si una transición manual está habilitada o exige motivo, y el valor de
 * cada parámetro. Sí actualiza lo que es del código. Ninguna fila se borra. Correrla dos veces, o en
 * dos procesos a la vez, no repite nada: las inserciones omiten las filas que ya existen.
 */

type Cliente = Pick<
  Prisma.TransactionClient,
  'catalogo' | 'itemCatalogo' | 'parametro' | 'estadoConfig' | 'transicionConfig'
>;

export type ResultadoDeSincronizacion = { creados: number; actualizados: number };

export async function sincronizarConfiguracion(
  cliente: Cliente,
): Promise<ResultadoDeSincronizacion> {
  const resultados = [
    await sincronizarCatalogos(cliente),
    await sincronizarValores(cliente),
    await sincronizarParametros(cliente),
    await sincronizarEstados(cliente),
    await sincronizarTransiciones(cliente),
  ];
  return {
    creados: resultados.reduce((suma, { creados }) => suma + creados, 0),
    actualizados: resultados.reduce((suma, { actualizados }) => suma + actualizados, 0),
  };
}

/** El nombre y la descripción de cada catálogo son del código. */
async function sincronizarCatalogos(cliente: Cliente): Promise<ResultadoDeSincronizacion> {
  const existentes = new Map(
    (
      await cliente.catalogo.findMany({ select: { clave: true, nombre: true, descripcion: true } })
    ).map((catalogo) => [catalogo.clave, catalogo]),
  );
  let actualizados = 0;
  for (const { clave, nombre, descripcion } of CATALOGOS) {
    const existente = existentes.get(clave);
    if (existente && (existente.nombre !== nombre || existente.descripcion !== descripcion)) {
      await cliente.catalogo.update({ where: { clave }, data: { nombre, descripcion } });
      actualizados += 1;
    }
  }
  const nuevos = CATALOGOS.filter(({ clave }) => !existentes.has(clave)).map(
    ({ clave, nombre, descripcion }) => ({ clave, nombre, descripcion }),
  );
  const { count } =
    nuevos.length > 0
      ? await cliente.catalogo.createMany({ data: nuevos, skipDuplicates: true })
      : { count: 0 };
  return { creados: count, actualizados };
}

/**
 * Agrega los valores iniciales que faltan. Un valor que el administrador renombró, ordenó o desactivó
 * no se toca. Lo único del código es si la plataforma usa el valor (`esSistema`): un valor que pasa a
 * usarse queda además activo.
 */
async function sincronizarValores(cliente: Cliente): Promise<ResultadoDeSincronizacion> {
  const catalogos = new Map(
    (
      await cliente.catalogo.findMany({
        where: { clave: { in: CATALOGOS.map(({ clave }) => clave) } },
        select: { id: true, clave: true },
      })
    ).map(({ clave, id }) => [clave, id]),
  );
  const existentes = await cliente.itemCatalogo.findMany({
    where: { catalogoId: { in: [...catalogos.values()] } },
    select: { id: true, catalogoId: true, codigo: true, esSistema: true },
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
      } else if (esSistema && !existente.esSistema) {
        await cliente.itemCatalogo.update({
          where: { id: existente.id },
          data: { esSistema: true, activo: true },
        });
        actualizados += 1;
      }
    }
  }
  // Un valor que la plataforma dejó de usar vuelve a ser como cualquier otro.
  for (const valor of existentes) {
    if (valor.esSistema && !delSistema.has(`${valor.catalogoId}:${valor.codigo}`)) {
      await cliente.itemCatalogo.update({ where: { id: valor.id }, data: { esSistema: false } });
      actualizados += 1;
    }
  }
  const { count } =
    nuevos.length > 0
      ? await cliente.itemCatalogo.createMany({ data: nuevos, skipDuplicates: true })
      : { count: 0 };
  return { creados: count, actualizados };
}

/** El tipo, el módulo, el nombre y la descripción son del código; el valor, del administrador. */
async function sincronizarParametros(cliente: Cliente): Promise<ResultadoDeSincronizacion> {
  const existentes = new Map(
    (
      await cliente.parametro.findMany({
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
      await cliente.parametro.update({
        where: { clave },
        data: { tipo, modulo, nombre, descripcion },
      });
      actualizados += 1;
    }
  }
  const { count } =
    nuevos.length > 0
      ? await cliente.parametro.createMany({ data: nuevos, skipDuplicates: true })
      : { count: 0 };
  return { creados: count, actualizados };
}

/** La etiqueta, el color y la descripción de un estado son del administrador: solo se agregan. */
async function sincronizarEstados(cliente: Cliente): Promise<ResultadoDeSincronizacion> {
  const existentes = new Set(
    (await cliente.estadoConfig.findMany({ select: { entidad: true, codigo: true } })).map(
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
      ? await cliente.estadoConfig.createMany({ data: nuevos, skipDuplicates: true })
      : { count: 0 };
  return { creados: count, actualizados: 0 };
}

/**
 * La regla, la acción, el permiso y si la transición es automática o exige motivo por regla son del
 * código. Si están habilitadas y si exigen motivo es del administrador, salvo en una automática, que
 * siempre está habilitada, y en una con motivo obligatorio, que siempre lo exige.
 */
async function sincronizarTransiciones(cliente: Cliente): Promise<ResultadoDeSincronizacion> {
  const existentes = new Map(
    (await cliente.transicionConfig.findMany({ where: { entidad: 'TARJETA' } })).map(
      (transicion) => [`${transicion.desde}:${transicion.hacia}`, transicion],
    ),
  );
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
        requiereMotivo: motivoObligatorio || transicion.requiereMotivo === true,
        activa: true,
      });
      continue;
    }
    const cambiaElCodigo = (Object.keys(delCodigo) as (keyof typeof delCodigo)[]).some(
      (campo) => existente[campo] !== delCodigo[campo],
    );
    const debeHabilitarse = automatica && !existente.activa;
    const debeExigirMotivo = motivoObligatorio && !existente.requiereMotivo;
    if (cambiaElCodigo || debeHabilitarse || debeExigirMotivo) {
      await cliente.transicionConfig.update({
        where: { id: existente.id },
        data: {
          ...delCodigo,
          ...(debeHabilitarse ? { activa: true } : {}),
          ...(debeExigirMotivo ? { requiereMotivo: true } : {}),
        },
      });
      actualizados += 1;
    }
  }
  const { count } =
    nuevas.length > 0
      ? await cliente.transicionConfig.createMany({ data: nuevas, skipDuplicates: true })
      : { count: 0 };
  return { creados: count, actualizados };
}

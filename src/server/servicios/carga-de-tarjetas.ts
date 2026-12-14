import { createHash } from 'node:crypto';

import { Prisma } from '@/generated/prisma/client';
import {
  COLUMNAS_DE_LA_CARGA_DE_TARJETAS,
  ESTADOS_DE_LOTE,
  leerFechaDelArchivo,
  leerTipoDeOrigen,
  rutaComun,
  type AnulacionDeLote,
  type ColumnaDeCargaDeTarjetas,
} from '@/lib/carga-de-tarjetas';
import {
  etiquetaDeOrigen,
  etiquetaDeProveedor,
  NOMBRES_DE_TIPO_DE_ORIGEN,
  numeroDeOrigen,
  rutDeProveedor,
  type TipoDeOrigen,
} from '@/lib/catalogos-de-adquisicion';
import { diaEnChile, type Dia } from '@/lib/fechas';
import { formatearMonto } from '@/lib/formato';
import { normalizarTexto } from '@/lib/regiones';
import { formatearRut } from '@/lib/rut';
import { aFechaSinHora, identificadorDeTarjeta, montoEnPesos } from '@/lib/tarjetas';
import type { ContextoDeServicio } from '@/server/acciones/cliente';
import { almacen, nuevaClaveDeAlmacen } from '@/server/almacenamiento';
import { etiquetaInicial } from '@/server/configuracion/estados';
import { exigirTopeDiarioDeSubidas } from '@/server/demo/topes';
import { ErrorDeConflicto, ErrorDeNegocio, ErrorNoEncontrado } from '@/server/errores';
import type { LectorDeParametros } from '@/server/parametros';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { estaEnAlcance, exigirAlcance } from '@/server/permisos/verificar';

import { leerFilasDelArchivo, type ArchivoDeCarga, type FormatoDeCarga } from './archivos-de-carga';
import { eliminarArchivoSuelto } from './archivos-sueltos';
import { anularTarjetasDeLote } from './estados-de-tarjeta';

/**
 * Carga masiva de tarjetas desde Excel o CSV (C.2, L.5; docs/05-reglas-de-negocio.md, sección 1.4).
 * Primero se revisa todo el archivo y se muestra cada fila con sus errores, sin guardar nada
 * (RN-21). La carga se confirma solo sin errores: en una transacción se crean el lote, su archivo
 * original y todas las tarjetas, o nada (RN-22, RN-24). Cada fila cumple las reglas del registro
 * individual (RN-14 a RN-18), y el identificador no se repite en el archivo ni en la base (RN-23).
 * Cargar exige `tarjetas.cargar_masivo` sobre la unidad de cada fila.
 */

const PERMISO: ClaveDePermiso = 'tarjetas.cargar_masivo';

/** Estado con que nace toda tarjeta (RN-01). */
const ESTADO_AL_REGISTRAR = 'DISPONIBLE';

/** Filas por inserción, una tras otra: la transacción usa una sola conexión (docs/07, trampas). */
const FILAS_POR_INSERCION = 1000;

/** Largo máximo del nombre del archivo que se guarda como dato. */
const LARGO_MAXIMO_DEL_NOMBRE = 255;

const NOMBRES = Object.fromEntries(
  COLUMNAS_DE_LA_CARGA_DE_TARJETAS.map((columna) => [columna.columna, columna.titulo]),
) as Record<ColumnaDeCargaDeTarjetas, string>;

const FORMATO: FormatoDeCarga<ColumnaDeCargaDeTarjetas> = {
  encabezados: Object.fromEntries(
    COLUMNAS_DE_LA_CARGA_DE_TARJETAS.flatMap((columna) =>
      [columna.titulo, columna.columna, ...columna.otrosEncabezados].map((encabezado) => [
        normalizarTexto(encabezado),
        columna.columna,
      ]),
    ),
  ),
  obligatorias: COLUMNAS_DE_LA_CARGA_DE_TARJETAS.filter((columna) => columna.obligatoria).map(
    (columna) => columna.columna,
  ),
  nombres: NOMBRES,
  // El archivo original se guarda con su lote: nunca puede traer un código secreto (C.7).
  prohibidas: {
    palabras: ['clave', 'pin', 'canje', 'contrasena', 'password', 'cvv', 'cvc'],
    motivo:
      'Quítela y vuelva a subirlo: la plataforma nunca guarda la clave, el PIN ni el código de canje de una tarjeta.',
  },
};

/** Unidad inexistente o fuera del alcance: el mismo mensaje, para no revelar qué existe. */
export const UNIDAD_NO_DISPONIBLE =
  'Código de unidad: no hay una unidad con ese código a su alcance.';

/** Fila del archivo, con su número tal como se ve en la planilla. */
export type FilaDeCargaDeTarjetas = {
  fila: number;
  identificador: string;
  rutProveedor: string;
  tipoOrigen: string;
  numeroOrigen: string;
  monto: string;
  codigoImputacion: string;
  codigoCuenta: string;
  fechaAdquisicion: string;
  fechaVencimiento: string;
  codigoUnidad: string;
};

/** Fila revisada: los valores como quedarán, si se pudieron leer, y sus errores. */
export type FilaDeTarjetaRevisada = FilaDeCargaDeTarjetas & {
  /** Nombre de la unidad, si se encontró a su alcance. */
  unidad: string | null;
  errores: string[];
};

export type RevisionDeCargaDeTarjetas = {
  filas: FilaDeTarjetaRevisada[];
  validas: number;
  conErrores: number;
};

type Proveedor = { id: string; rut: string; razonSocial: string; nombreFantasia: string | null };
type Origen = { id: string; tipo: TipoDeOrigen; numero: string };
type Unidad = { id: string; codigo: string; nombre: string; ruta: string };

/** Tarjeta lista para crear, con sus valores ya resueltos. */
type TarjetaLista = {
  identificador: string;
  proveedor: Proveedor;
  origen: Origen;
  montoInicial: number;
  imputacion: { id: string; codigo: string };
  cuenta: { id: string; codigo: string };
  fechaAdquisicion: string;
  /** Vacía si la fila no la trae. */
  fechaVencimiento: string;
  unidad: Unidad;
};

type FilaResuelta = { fila: FilaDeTarjetaRevisada; lista: TarjetaLista | null };

/** Lee el archivo y devuelve sus filas. Un archivo que no se puede usar es un error del campo. */
export async function leerArchivoDeTarjetas(
  archivo: ArchivoDeCarga,
  cliente: LectorDeParametros,
): Promise<FilaDeCargaDeTarjetas[]> {
  const filas = await leerFilasDelArchivo(archivo, FORMATO, cliente);
  return filas.map(({ fila, valores }) => ({
    fila,
    identificador: valores.identificador,
    rutProveedor: valores.rut_proveedor,
    tipoOrigen: valores.tipo_origen,
    numeroOrigen: valores.numero_origen,
    monto: valores.monto,
    codigoImputacion: valores.codigo_imputacion.toUpperCase(),
    codigoCuenta: valores.codigo_cuenta.toUpperCase(),
    fechaAdquisicion: valores.fecha_adquisicion,
    fechaVencimiento: valores.fecha_vencimiento,
    codigoUnidad: valores.codigo_unidad.toUpperCase(),
  }));
}

/** El mensaje dentro de la frase «Columna: mensaje», con minúscula inicial salvo en una sigla. */
function enColumna(columna: ColumnaDeCargaDeTarjetas, mensaje: string): string {
  const texto = /^\p{Lu}{2}/u.test(mensaje)
    ? mensaje
    : mensaje.charAt(0).toLowerCase() + mensaje.slice(1);
  return `${NOMBRES[columna]}: ${texto}`;
}

/** Primer mensaje de un esquema que rechaza el valor. */
function problemaDe(resultado: { success: boolean; error?: { issues: { message: string }[] } }) {
  return resultado.success ? null : (resultado.error?.issues[0]?.message ?? 'Valor inválido.');
}

function comparar(a: Dia, b: Dia): number {
  return a.anio - b.anio || a.mes - b.mes || a.dia - b.dia;
}

function diaDe(texto: string): Dia {
  const fecha = aFechaSinHora(texto);
  return { anio: fecha.getUTCFullYear(), mes: fecha.getUTCMonth() + 1, dia: fecha.getUTCDate() };
}

/** «aaaa-mm-dd» como «dd-mm-aaaa», para la vista previa. */
function comoFechaChilena(dia: string): string {
  const [anio, mes, diaDelMes] = dia.split('-');
  return `${diaDelMes}-${mes}-${anio}`;
}

function articuloDe(tipo: TipoDeOrigen): string {
  return tipo === 'ORDEN_COMPRA' ? 'una' : 'un';
}

/** Valores de los catálogos y unidades que nombra el archivo, en una consulta por tabla. */
async function leerReferencias(filas: FilaDeCargaDeTarjetas[], ctx: ContextoDeServicio) {
  const valores = (lectura: (fila: FilaDeCargaDeTarjetas) => string | null) => [
    ...new Set(filas.map(lectura).filter((valor): valor is string => Boolean(valor))),
  ];
  const ruts = valores((fila) => {
    const rut = rutDeProveedor.safeParse(fila.rutProveedor);
    return rut.success ? rut.data : null;
  });
  const numeros = valores((fila) => {
    const numero = numeroDeOrigen.safeParse(fila.numeroOrigen);
    return numero.success ? numero.data : null;
  });
  // Una tras otra: la transacción usa una sola conexión (docs/07, trampas).
  const proveedores = await ctx.tx.proveedor.findMany({
    where: { rut: { in: ruts } },
    select: { id: true, rut: true, razonSocial: true, nombreFantasia: true, activo: true },
  });
  const origenes = await ctx.tx.origenAdquisicion.findMany({
    where: { numero: { in: numeros } },
    select: { id: true, tipo: true, numero: true, activo: true },
  });
  const imputaciones = await ctx.tx.imputacionPresupuestaria.findMany({
    where: { codigo: { in: valores((fila) => fila.codigoImputacion) } },
    select: { id: true, codigo: true, activa: true },
  });
  const cuentas = await ctx.tx.cuentaContable.findMany({
    where: { codigo: { in: valores((fila) => fila.codigoCuenta) } },
    select: { id: true, codigo: true, activa: true },
  });
  const unidades = await ctx.tx.unidadOrganizacional.findMany({
    where: { codigo: { in: valores((fila) => fila.codigoUnidad) } },
    select: { id: true, codigo: true, nombre: true, ruta: true, activa: true },
  });
  const identificadores = valores((fila) => {
    const identificador = identificadorDeTarjeta.safeParse(fila.identificador);
    return identificador.success ? identificador.data : null;
  });
  const registradas = await ctx.tx.tarjeta.findMany({
    where: { identificador: { in: identificadores } },
    select: { identificador: true },
  });
  return {
    proveedores: new Map(proveedores.map((proveedor) => [proveedor.rut, proveedor])),
    origenes: new Map(origenes.map((origen) => [`${origen.tipo}|${origen.numero}`, origen])),
    imputaciones: new Map(imputaciones.map((imputacion) => [imputacion.codigo, imputacion])),
    cuentas: new Map(cuentas.map((cuenta) => [cuenta.codigo, cuenta])),
    unidades: new Map(unidades.map((unidad) => [unidad.codigo, unidad])),
    registradas: new Set(registradas.map((tarjeta) => tarjeta.identificador)),
  };
}

const MONTO = montoEnPesos('Ingrese el monto asignado.');

/** Revisa cada fila con las reglas del registro individual y busca identificadores repetidos. */
async function resolver(
  filas: FilaDeCargaDeTarjetas[],
  ctx: ContextoDeServicio,
  ahora: Date,
): Promise<FilaResuelta[]> {
  const referencias = await leerReferencias(filas, ctx);
  const hoy = diaEnChile(ahora);
  const primeraFilaDe = new Map<string, number>();

  return filas.map((original): FilaResuelta => {
    const errores: string[] = [];
    const error = (columna: ColumnaDeCargaDeTarjetas, mensaje: string) =>
      errores.push(enColumna(columna, mensaje));
    const revisada: FilaDeTarjetaRevisada = { ...original, unidad: null, errores };

    // Identificador (RN-14, RN-23)
    const identificador = identificadorDeTarjeta.safeParse(original.identificador);
    if (!identificador.success) {
      error('identificador', problemaDe(identificador) ?? '');
    } else {
      revisada.identificador = identificador.data;
      const primera = primeraFilaDe.get(identificador.data);
      if (primera !== undefined) {
        error('identificador', `se repite en el archivo: ya está en la fila ${primera}.`);
      } else {
        primeraFilaDe.set(identificador.data, original.fila);
      }
      if (referencias.registradas.has(identificador.data)) {
        error('identificador', 'ya existe una tarjeta con este identificador.');
      }
    }

    // Proveedor
    let proveedor: Proveedor | null = null;
    const rut = rutDeProveedor.safeParse(original.rutProveedor);
    if (!original.rutProveedor) {
      error('rut_proveedor', 'ingrese el RUT del proveedor.');
    } else if (!rut.success) {
      error('rut_proveedor', 'el RUT no es válido: revise el número y el dígito verificador.');
    } else {
      revisada.rutProveedor = formatearRut(rut.data);
      const encontrado = referencias.proveedores.get(rut.data);
      if (!encontrado) error('rut_proveedor', 'no hay un proveedor con ese RUT.');
      else if (!encontrado.activo) error('rut_proveedor', 'el proveedor está desactivado.');
      else proveedor = encontrado;
    }

    // Origen de la adquisición
    let origen: Origen | null = null;
    const tipo = leerTipoDeOrigen(original.tipoOrigen);
    const numero = numeroDeOrigen.safeParse(original.numeroOrigen);
    if (!tipo) error('tipo_origen', 'escriba Orden de compra, Convenio o Proyecto.');
    else revisada.tipoOrigen = NOMBRES_DE_TIPO_DE_ORIGEN[tipo];
    if (!original.numeroOrigen) {
      error('numero_origen', 'ingrese el número de la orden de compra, convenio o proyecto.');
    } else if (!numero.success) {
      error('numero_origen', problemaDe(numero) ?? '');
    } else {
      revisada.numeroOrigen = numero.data;
      if (tipo) {
        const encontrado = referencias.origenes.get(`${tipo}|${numero.data}`);
        const nombre = NOMBRES_DE_TIPO_DE_ORIGEN[tipo].toLowerCase();
        if (!encontrado)
          error('numero_origen', `no hay ${articuloDe(tipo)} ${nombre} con ese número.`);
        else if (!encontrado.activo) {
          error('numero_origen', 'el origen de la adquisición está desactivado.');
        } else origen = encontrado;
      }
    }

    // Monto (RN-16)
    const monto = MONTO.safeParse(original.monto);
    if (!monto.success) error('monto', problemaDe(monto) ?? '');
    else revisada.monto = formatearMonto(monto.data);

    // Imputación y cuenta contable
    let imputacion: TarjetaLista['imputacion'] | null = null;
    if (!original.codigoImputacion) {
      error('codigo_imputacion', 'ingrese el código de la imputación presupuestaria.');
    } else {
      const encontrada = referencias.imputaciones.get(original.codigoImputacion);
      if (!encontrada) {
        error('codigo_imputacion', 'no hay una imputación presupuestaria con ese código.');
      } else if (!encontrada.activa) {
        error('codigo_imputacion', 'la imputación presupuestaria está desactivada.');
      } else imputacion = encontrada;
    }
    let cuenta: TarjetaLista['cuenta'] | null = null;
    if (!original.codigoCuenta) {
      error('codigo_cuenta', 'ingrese el código de la cuenta contable.');
    } else {
      const encontrada = referencias.cuentas.get(original.codigoCuenta);
      if (!encontrada) error('codigo_cuenta', 'no hay una cuenta contable con ese código.');
      else if (!encontrada.activa) error('codigo_cuenta', 'la cuenta contable está desactivada.');
      else cuenta = encontrada;
    }

    // Fechas (supuestos de T2.1): no se adquiere en el futuro ni se registra una tarjeta vencida.
    const adquisicion = original.fechaAdquisicion
      ? leerFechaDelArchivo(original.fechaAdquisicion)
      : null;
    if (!original.fechaAdquisicion) {
      error('fecha_adquisicion', 'ingrese la fecha de adquisición.');
    } else if (!adquisicion) {
      error('fecha_adquisicion', 'escriba la fecha como dd-mm-aaaa.');
    } else {
      revisada.fechaAdquisicion = comoFechaChilena(adquisicion);
      if (comparar(diaDe(adquisicion), hoy) > 0) {
        error('fecha_adquisicion', 'no puede ser posterior a hoy.');
      }
    }
    const vencimiento = original.fechaVencimiento
      ? leerFechaDelArchivo(original.fechaVencimiento)
      : '';
    if (vencimiento === null) {
      error('fecha_vencimiento', 'escriba la fecha como dd-mm-aaaa.');
    } else if (vencimiento) {
      revisada.fechaVencimiento = comoFechaChilena(vencimiento);
      if (adquisicion && vencimiento < adquisicion) {
        error('fecha_vencimiento', 'no puede ser anterior a la de adquisición.');
      } else if (comparar(diaDe(vencimiento), hoy) < 0) {
        error('fecha_vencimiento', 'la tarjeta ya venció. Una tarjeta vencida no se registra.');
      }
    }

    // Unidad que la custodiará (RN-18), activa y dentro del alcance
    let unidad: Unidad | null = null;
    const encontrada = referencias.unidades.get(original.codigoUnidad);
    if (!original.codigoUnidad) {
      error('codigo_unidad', 'ingrese el código de la unidad que custodiará la tarjeta.');
    } else if (!encontrada || !estaEnAlcance(ctx.usuario, PERMISO, encontrada.ruta)) {
      errores.push(UNIDAD_NO_DISPONIBLE);
    } else if (!encontrada.activa) {
      error('codigo_unidad', 'la unidad está desactivada.');
    } else {
      unidad = encontrada;
      revisada.unidad = encontrada.nombre;
    }

    const lista =
      errores.length === 0 &&
      identificador.success &&
      proveedor &&
      origen &&
      monto.success &&
      imputacion &&
      cuenta &&
      adquisicion &&
      vencimiento !== null &&
      unidad
        ? {
            identificador: identificador.data,
            proveedor,
            origen,
            montoInicial: monto.data,
            imputacion,
            cuenta,
            fechaAdquisicion: adquisicion,
            fechaVencimiento: vencimiento,
            unidad,
          }
        : null;
    return { fila: revisada, lista };
  });
}

/** Revisa el archivo sin guardar nada (RN-21): cada fila con sus errores. */
export async function revisarCargaDeTarjetas(
  filas: FilaDeCargaDeTarjetas[],
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<RevisionDeCargaDeTarjetas> {
  const revisadas = (await resolver(filas, ctx, ahora)).map(({ fila }) => fila);
  const conErrores = revisadas.filter((fila) => fila.errores.length > 0).length;
  return { filas: revisadas, validas: revisadas.length - conErrores, conErrores };
}

function esIdentificadorRepetido(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    JSON.stringify(error.meta ?? {}).includes('identificador')
  );
}

/** Tipo de contenido del archivo, que el lector ya comprobó por su contenido. */
function tipoDeContenido(archivo: ArchivoDeCarga): string {
  return archivo.nombre.toLowerCase().endsWith('.xlsx')
    ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    : 'text/csv';
}

/**
 * Carga las tarjetas del archivo (RN-22, RN-24): revisa de nuevo cada fila y, si ninguna tiene
 * errores, crea el lote, su archivo original y todas las tarjetas, cada una con su movimiento
 * «Registro» y su evento. Todo o nada: la acción corre en una transacción.
 */
export async function cargarTarjetas(
  archivo: ArchivoDeCarga,
  filas: FilaDeCargaDeTarjetas[],
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<{ loteId: string; creadas: number }> {
  const resueltas = await resolver(filas, ctx, ahora);
  const listas = resueltas.flatMap(({ lista }) => (lista ? [lista] : []));
  if (listas.length < resueltas.length) {
    throw new ErrorDeNegocio(
      'El archivo tiene filas con errores. Corríjalas, revise el archivo de nuevo y vuelva a cargarlo.',
    );
  }

  // El lote toma la unidad común más baja de sus tarjetas: la que da su alcance.
  const ruta = rutaComun([...new Set(listas.map((tarjeta) => tarjeta.unidad.ruta))]);
  const unidadDelLote = await ctx.tx.unidadOrganizacional.findFirst({
    where: { ruta },
    select: { id: true, codigo: true, nombre: true },
  });
  if (!unidadDelLote) throw new Error(`No hay una unidad con la ruta ${ruta}`);
  const tipoDocumental = await ctx.tx.itemCatalogo.findFirst({
    where: { codigo: 'ARCHIVO_DE_CARGA', catalogo: { clave: 'TIPO_DOCUMENTAL' } },
    select: { id: true },
  });
  if (!tipoDocumental) throw new Error('Falta el tipo documental «Archivo de carga»');
  // El archivo original se guarda en el almacén: en la DEMO cuenta para el tope diario (T14.2).
  await exigirTopeDiarioDeSubidas(ctx.tx, archivo.contenido.byteLength, ahora);

  const nombre = archivo.nombre.slice(0, LARGO_MAXIMO_DEL_NOMBRE);
  const lote = await ctx.tx.loteCarga.create({
    data: {
      tipo: 'TARJETAS',
      totalFilas: listas.length,
      unidadId: unidadDelLote.id,
      creadoPorId: ctx.usuario.id,
      creadoEn: ahora,
    },
    select: { id: true },
  });
  const clave = nuevaClaveDeAlmacen(ahora);
  const sha256 = createHash('sha256').update(archivo.contenido).digest('hex');
  await ctx.tx.documento.create({
    data: {
      tipoDocumentalId: tipoDocumental.id,
      origen: 'CARGA',
      nombreOriginal: nombre,
      mime: tipoDeContenido(archivo),
      tamanoBytes: archivo.contenido.byteLength,
      sha256,
      claveAlmacen: clave,
      loteCargaId: lote.id,
      unidadId: unidadDelLote.id,
      subidoPorId: ctx.usuario.id,
      subidoEn: ahora,
    },
  });

  const creadas: { id: string; identificador: string }[] = [];
  for (let inicio = 0; inicio < listas.length; inicio += FILAS_POR_INSERCION) {
    try {
      creadas.push(
        ...(await ctx.tx.tarjeta.createManyAndReturn({
          data: listas.slice(inicio, inicio + FILAS_POR_INSERCION).map((tarjeta) => ({
            identificador: tarjeta.identificador,
            proveedorId: tarjeta.proveedor.id,
            origenId: tarjeta.origen.id,
            imputacionId: tarjeta.imputacion.id,
            cuentaContableId: tarjeta.cuenta.id,
            montoInicial: tarjeta.montoInicial,
            fechaAdquisicion: aFechaSinHora(tarjeta.fechaAdquisicion),
            fechaVencimiento: tarjeta.fechaVencimiento
              ? aFechaSinHora(tarjeta.fechaVencimiento)
              : null,
            estado: ESTADO_AL_REGISTRAR,
            unidadCustodiaId: tarjeta.unidad.id,
            loteCargaId: lote.id,
            creadoPorId: ctx.usuario.id,
          })),
          select: { id: true, identificador: true },
        })),
      );
    } catch (error) {
      if (esIdentificadorRepetido(error)) {
        throw new ErrorDeNegocio(
          'Mientras tanto se registró otra tarjeta con uno de estos identificadores. Revise el archivo de nuevo.',
        );
      }
      throw error;
    }
  }
  const idPorIdentificador = new Map(creadas.map((tarjeta) => [tarjeta.identificador, tarjeta.id]));
  const idDe = (identificador: string): string => {
    const id = idPorIdentificador.get(identificador);
    if (!id) throw new Error(`No se creó la tarjeta ${identificador}`);
    return id;
  };

  // Primer movimiento del historial de cada tarjeta (C.9), con la referencia a su lote.
  const movimientos = listas.map((tarjeta): Prisma.MovimientoTarjetaCreateManyInput => ({
    tarjetaId: idDe(tarjeta.identificador),
    tipo: 'REGISTRO',
    estadoNuevo: ESTADO_AL_REGISTRAR,
    unidadDestinoId: tarjeta.unidad.id,
    monto: tarjeta.montoInicial,
    referenciaTipo: 'LoteCarga',
    referenciaId: lote.id,
    usuarioId: ctx.usuario.id,
    fecha: ahora,
  }));
  for (let inicio = 0; inicio < movimientos.length; inicio += FILAS_POR_INSERCION) {
    await ctx.tx.movimientoTarjeta.createMany({
      data: movimientos.slice(inicio, inicio + FILAS_POR_INSERCION),
    });
  }

  ctx.anotarEvento({
    descripcion: `Cargó ${listas.length === 1 ? '1 tarjeta' : `${listas.length} tarjetas`} desde el archivo ${nombre}`,
    entidadTipo: 'LoteCarga',
    entidadId: lote.id,
    entidadFolio: nombre,
    datosDespues: {
      archivo: nombre,
      tarjetas: listas.length,
      unidad: `${unidadDelLote.codigo} · ${unidadDelLote.nombre}`,
      sha256,
      estado: ESTADOS_DE_LOTE.CONFIRMADO.etiqueta,
    },
  });
  const estado = etiquetaInicial('TARJETA', ESTADO_AL_REGISTRAR);
  for (const tarjeta of listas) {
    ctx.anotarEvento({
      descripcion: `Registró la tarjeta ${tarjeta.identificador} por carga masiva`,
      entidadTipo: 'Tarjeta',
      entidadId: idDe(tarjeta.identificador),
      entidadFolio: tarjeta.identificador,
      datosDespues: {
        identificador: tarjeta.identificador,
        proveedor: etiquetaDeProveedor(tarjeta.proveedor),
        origen: etiquetaDeOrigen(tarjeta.origen),
        tipoDeOrigen: NOMBRES_DE_TIPO_DE_ORIGEN[tarjeta.origen.tipo],
        montoInicial: tarjeta.montoInicial,
        imputacion: tarjeta.imputacion.codigo,
        cuentaContable: tarjeta.cuenta.codigo,
        fechaAdquisicion: tarjeta.fechaAdquisicion,
        fechaVencimiento: tarjeta.fechaVencimiento,
        estado,
        unidadCustodia: `${tarjeta.unidad.codigo} · ${tarjeta.unidad.nombre}`,
        lote: nombre,
      },
    });
  }

  // El archivo original se guarda al final: si algo falla antes, no queda un archivo suelto. Si la
  // transacción no se confirma después, el cliente de acciones lo borra.
  ctx.alDeshacer?.(() => eliminarArchivoSuelto(clave));
  await almacen().guardar(clave, archivo.contenido);
  return { loteId: lote.id, creadas: listas.length };
}

/** Final de la descripción del evento: «y sus 50 tarjetas». */
function conSusTarjetas(anuladas: number): string {
  if (anuladas === 0) return ', cuyas tarjetas ya estaban anuladas';
  return anuladas === 1 ? ' y su tarjeta' : ` y sus ${anuladas} tarjetas`;
}

/**
 * «Anular lote» (RN-24): exige `tarjetas.cargar_masivo` sobre la unidad del lote (fuera de alcance,
 * «no encontrado»), compara y aumenta su versión, y anula todas sus tarjetas por la máquina de
 * estados, que rechaza el lote completo si alguna ya fue asignada.
 */
export async function anularLoteDeCarga(
  entrada: AnulacionDeLote,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<{ id: string; version: number; anuladas: number }> {
  const lote = await ctx.tx.loteCarga.findUnique({
    where: { id: entrada.loteId },
    select: {
      id: true,
      estado: true,
      version: true,
      unidad: { select: { ruta: true } },
      documentos: { select: { nombreOriginal: true }, orderBy: { subidoEn: 'asc' }, take: 1 },
    },
  });
  if (!lote) throw new ErrorNoEncontrado(`Lote ${entrada.loteId} inexistente`);
  exigirAlcance(ctx.usuario, PERMISO, lote.unidad.ruta);
  if (lote.estado === 'ANULADO') throw new ErrorDeNegocio('El lote ya está anulado.');

  const archivo = lote.documentos[0]?.nombreOriginal ?? 'sin archivo';
  // Primero las tarjetas: la máquina de estados revisa el motivo y rechaza el lote completo si una
  // no se puede anular. Después el lote, comparando su versión.
  const { motivo, anuladas } = await anularTarjetasDeLote(
    ctx,
    { loteId: lote.id, archivo, motivoId: entrada.motivoId, detalle: entrada.detalle },
    ahora,
  );
  const { count } = await ctx.tx.loteCarga.updateMany({
    where: { id: lote.id, version: entrada.version, estado: 'CONFIRMADO' },
    data: {
      estado: 'ANULADO',
      motivoAnulacionId: motivo.id,
      detalleAnulacion: entrada.detalle === '' ? null : entrada.detalle,
      anuladoEn: ahora,
      anuladoPorId: ctx.usuario.id,
      version: { increment: 1 },
    },
  });
  if (count === 0) throw new ErrorDeConflicto(`Lote ${lote.id}, versión ${entrada.version}`);

  ctx.anotarEvento({
    descripcion: `Anuló el lote de carga ${archivo}${conSusTarjetas(anuladas)}`,
    entidadTipo: 'LoteCarga',
    entidadId: lote.id,
    entidadFolio: archivo,
    datosAntes: { estado: ESTADOS_DE_LOTE.CONFIRMADO.etiqueta },
    datosDespues: {
      estado: ESTADOS_DE_LOTE.ANULADO.etiqueta,
      motivo: motivo.nombre,
      ...(entrada.detalle ? { detalle: entrada.detalle } : {}),
      tarjetasAnuladas: anuladas,
    },
  });
  return { id: lote.id, version: lote.version + 1, anuladas };
}

import { Prisma } from '@/generated/prisma/client';
import { cantidadDeTarjetas } from '@/lib/asignaciones';
import {
  INSTITUCION,
  nombreDelDocumento,
  PLANTILLAS_DE_DOCUMENTO,
  PLATAFORMA,
  type ContenidoDeDocumento,
  type DatoDelDocumento,
  type PlantillaDeDocumento,
} from '@/lib/documentos';
import { formatearFechaCalendario, formatearFechaHora, formatearMonto } from '@/lib/formato';
import { cantidadDeGastos, TIPOS_DE_DOCUMENTO, TIPOS_DE_RENDICION } from '@/lib/rendiciones';
import { almacen, nuevaClaveDeAlmacen } from '@/server/almacenamiento';
import { eventoDeLaPlataforma, registrarEnBitacora } from '@/server/auditoria/bitacora';
import { aJson } from '@/server/auditoria/huella';
import { db } from '@/server/db';
import { entorno } from '@/server/entorno';
import { generarCodigoDeReferencia } from '@/server/errores';
import {
  huellaDelArchivo,
  huellaDelContenido,
  nuevoCodigoDeVerificacion,
} from '@/server/pdf/autenticidad';
import { generarPdf } from '@/server/pdf/motor';
import { registro } from '@/server/registro';

import { eliminarArchivoSuelto } from './archivos-sueltos';

/**
 * Documentos que genera la plataforma (O.4, D.5; docs/05-reglas-de-negocio.md, sección 7): el
 * comprobante de asignación, el acta de entrega, el comprobante de traspaso de custodia y, desde
 * T4.4, el comprobante de rendición enviada (RN-48). Se generan
 * apenas se confirma la operación, fuera de su transacción (`despues` del cliente de acciones), y al
 * iniciar el servidor los que falten. Hay uno por registro y plantilla, y nunca se sobrescribe.
 */

/** Documento por generar: la plantilla y su registro, con el folio para los mensajes. */
export type DocumentoPorEmitir =
  | { plantilla: 'COMPROBANTE_ASIGNACION' | 'ACTA_ENTREGA'; asignacionId: string; folio: string }
  | { plantilla: 'COMPROBANTE_TRASPASO'; traspasoId: string; folio: string }
  | { plantilla: 'COMPROBANTE_RENDICION'; rendicionId: string; folio: string };

export type DocumentoEmitido = { id: string; codigo: string };

/** Lo que una plantilla toma del registro: el contenido propio, la unidad y quién registró el hecho. */
type DatosDelRegistro = {
  contenido: Pick<ContenidoDeDocumento, 'emisor' | 'secciones' | 'tabla' | 'nota' | 'firmas'>;
  unidadId: string;
  emisorId: string | null;
};

const persona = (usuario: { name: string; cargo: string | null }) =>
  usuario.cargo ? `${usuario.name} · ${usuario.cargo}` : usuario.name;

const unidad = (registro: { codigo: string; nombre: string }) =>
  `${registro.codigo} · ${registro.nombre}`;

const dato = (etiqueta: string, valor: string): DatoDelDocumento => ({ etiqueta, valor });

const NUMERO = { titulo: 'N.°', derecha: false, expandir: false };
const IDENTIFICADOR = { titulo: 'Identificador de la tarjeta', derecha: false, expandir: true };
const BENEFICIARIO = { titulo: 'Beneficiario', derecha: false, expandir: false };
const MONTO = { titulo: 'Monto asignado', derecha: true, expandir: false };

/**
 * Fila del total: la cantidad de filas (tarjetas, o gastos) y la suma de sus montos, bajo la última
 * columna.
 */
function filaDelTotal(
  columnas: number,
  montos: readonly number[],
  cantidad: (filas: number) => string = cantidadDeTarjetas,
): string[] {
  const total = montos.reduce((suma, monto) => suma + monto, 0);
  return [
    '',
    `Total: ${cantidad(montos.length)}`,
    ...Array<string>(columnas - 3).fill(''),
    formatearMonto(total),
  ];
}

// Plantillas: cada una lee su registro, fuera de toda transacción, y arma sus textos.

async function comprobanteDeAsignacion(asignacionId: string): Promise<DatosDelRegistro | null> {
  const asignacion = await db.asignacion.findUnique({
    where: { id: asignacionId },
    select: {
      fechaAsignacion: true,
      finalidadDetalle: true,
      unidadDestinoId: true,
      creadoPorId: true,
      centroResponsabilidad: { select: { codigo: true, nombre: true } },
      unidadOrigen: { select: { codigo: true, nombre: true } },
      unidadDestino: { select: { codigo: true, nombre: true } },
      responsable: { select: { name: true, cargo: true } },
      finalidad: { select: { nombre: true } },
      creadoPor: { select: { name: true } },
    },
  });
  if (!asignacion) return null;
  // Todas las tarjetas que se asignaron, también las que salieron después (RN-06).
  const tarjetas = await db.asignacionTarjeta.findMany({
    where: { asignacionId },
    orderBy: { tarjeta: { identificador: 'asc' } },
    select: {
      monto: true,
      tarjeta: { select: { identificador: true } },
      beneficiario: { select: { codigo: true } },
    },
  });
  const columnas = [NUMERO, IDENTIFICADOR, BENEFICIARIO, MONTO];
  return {
    unidadId: asignacion.unidadDestinoId,
    emisorId: asignacion.creadoPorId,
    contenido: {
      emisor: asignacion.creadoPor?.name ?? 'Sistema',
      secciones: [
        {
          titulo: 'Asignación',
          datos: [
            dato('Fecha y hora', formatearFechaHora(asignacion.fechaAsignacion)),
            dato('Unidad de origen', unidad(asignacion.unidadOrigen)),
            dato('Centro de responsabilidad', unidad(asignacion.centroResponsabilidad)),
            dato('Unidad de destino', unidad(asignacion.unidadDestino)),
          ],
        },
        {
          titulo: 'Responsable y finalidad',
          datos: [
            dato('Responsable', persona(asignacion.responsable)),
            dato('Finalidad o motivo', asignacion.finalidad.nombre),
            dato('Detalle de la finalidad', asignacion.finalidadDetalle ?? '—'),
          ],
        },
      ],
      tabla: {
        titulo: 'Tarjetas asignadas',
        columnas,
        filas: tarjetas.map((fila, indice) => [
          String(indice + 1),
          fila.tarjeta.identificador,
          fila.beneficiario?.codigo ?? 'No corresponde',
          formatearMonto(fila.monto),
        ]),
        total: filaDelTotal(
          columnas.length,
          tarjetas.map((fila) => fila.monto),
        ),
      },
      nota: null,
      firmas: [],
    },
  };
}

async function actaDeEntrega(asignacionId: string): Promise<DatosDelRegistro | null> {
  const asignacion = await db.asignacion.findUnique({
    where: { id: asignacionId },
    select: {
      folio: true,
      fechaEntrega: true,
      fechaLimiteRendicion: true,
      unidadDestinoId: true,
      centroResponsabilidad: { select: { codigo: true, nombre: true } },
      unidadDestino: { select: { codigo: true, nombre: true } },
      entregadoPor: { select: { name: true, cargo: true } },
      recibidoPor: { select: { name: true, cargo: true } },
    },
  });
  const { fechaEntrega, fechaLimiteRendicion, entregadoPor, recibidoPor } = asignacion ?? {};
  if (!asignacion || !fechaEntrega || !fechaLimiteRendicion || !entregadoPor || !recibidoPor) {
    return null;
  }
  // Las tarjetas que se entregaron: las de sus movimientos «Entrega», con el monto de ese momento.
  const filas = await db.asignacionTarjeta.findMany({
    where: { asignacionId },
    select: { tarjetaId: true, beneficiario: { select: { codigo: true } } },
  });
  const beneficiarios = new Map(filas.map((fila) => [fila.tarjetaId, fila.beneficiario?.codigo]));
  const movimientos = await db.movimientoTarjeta.findMany({
    where: {
      tarjetaId: { in: filas.map((fila) => fila.tarjetaId) },
      tipo: 'ENTREGA',
      referenciaTipo: 'Asignacion',
      referenciaId: asignacionId,
    },
    orderBy: { tarjeta: { identificador: 'asc' } },
    select: {
      tarjetaId: true,
      monto: true,
      fecha: true,
      usuarioId: true,
      usuario: { select: { name: true } },
      tarjeta: { select: { identificador: true } },
    },
  });
  const [primero] = movimientos;
  if (!primero) return null;
  const columnas = [NUMERO, IDENTIFICADOR, BENEFICIARIO, MONTO];
  const limite = formatearFechaCalendario(fechaLimiteRendicion);
  return {
    unidadId: asignacion.unidadDestinoId,
    emisorId: primero.usuarioId,
    contenido: {
      emisor: primero.usuario?.name ?? 'Sistema',
      secciones: [
        {
          titulo: 'Entrega',
          datos: [
            dato('Asignación', asignacion.folio),
            dato('Fecha de entrega', formatearFechaCalendario(fechaEntrega)),
            dato('Fecha y hora del registro', formatearFechaHora(primero.fecha)),
            dato('Centro de responsabilidad', unidad(asignacion.centroResponsabilidad)),
            dato('Unidad de destino', unidad(asignacion.unidadDestino)),
            dato('Entrega', persona(entregadoPor)),
            dato('Recibe', persona(recibidoPor)),
            dato('Plazo de rendición', `Hasta el ${limite}`),
          ],
        },
      ],
      tabla: {
        titulo: 'Tarjetas entregadas',
        columnas,
        filas: movimientos.map((movimiento, indice) => [
          String(indice + 1),
          movimiento.tarjeta.identificador,
          beneficiarios.get(movimiento.tarjetaId) ?? 'No corresponde',
          formatearMonto(movimiento.monto ?? 0),
        ]),
        total: filaDelTotal(
          columnas.length,
          movimientos.map((movimiento) => movimiento.monto ?? 0),
        ),
      },
      nota: `Con esta entrega, las tarjetas quedan a cargo de ${recibidoPor.name}, que rinde sus gastos hasta el ${limite}.`,
      firmas: [
        { rol: 'Entrega', nombre: entregadoPor.name },
        { rol: 'Recibe', nombre: recibidoPor.name },
      ],
    },
  };
}

async function comprobanteDeTraspaso(traspasoId: string): Promise<DatosDelRegistro | null> {
  const traspaso = await db.traspaso.findUnique({
    where: { id: traspasoId },
    select: {
      fecha: true,
      observacion: true,
      unidadDestinoId: true,
      creadoPorId: true,
      unidadOrigen: { select: { codigo: true, nombre: true } },
      unidadDestino: { select: { codigo: true, nombre: true } },
      entregadoPor: { select: { name: true, cargo: true } },
      recibidoPor: { select: { name: true, cargo: true } },
      creadoPor: { select: { name: true } },
    },
  });
  if (!traspaso) return null;
  // Las tarjetas traspasadas, con el monto asignado de ese momento, de sus movimientos.
  const filas = await db.traspasoTarjeta.findMany({
    where: { traspasoId },
    select: { tarjetaId: true },
  });
  const movimientos = await db.movimientoTarjeta.findMany({
    where: {
      tarjetaId: { in: filas.map((fila) => fila.tarjetaId) },
      tipo: 'TRASPASO_CUSTODIA',
      referenciaTipo: 'Traspaso',
      referenciaId: traspasoId,
    },
    orderBy: { tarjeta: { identificador: 'asc' } },
    select: { monto: true, tarjeta: { select: { identificador: true } } },
  });
  const columnas = [NUMERO, IDENTIFICADOR, MONTO];
  return {
    unidadId: traspaso.unidadDestinoId,
    emisorId: traspaso.creadoPorId,
    contenido: {
      emisor: traspaso.creadoPor?.name ?? 'Sistema',
      secciones: [
        {
          titulo: 'Traspaso de custodia',
          datos: [
            dato('Fecha y hora', formatearFechaHora(traspaso.fecha)),
            dato('Unidad de origen', unidad(traspaso.unidadOrigen)),
            dato('Unidad de destino', unidad(traspaso.unidadDestino)),
            dato('Entrega', persona(traspaso.entregadoPor)),
            dato('Recibe', persona(traspaso.recibidoPor)),
            dato('Observación', traspaso.observacion ?? '—'),
          ],
        },
      ],
      tabla: {
        titulo: 'Tarjetas traspasadas',
        columnas,
        filas: movimientos.map((movimiento, indice) => [
          String(indice + 1),
          movimiento.tarjeta.identificador,
          formatearMonto(movimiento.monto ?? 0),
        ]),
        total: filaDelTotal(
          columnas.length,
          movimientos.map((movimiento) => movimiento.monto ?? 0),
        ),
      },
      nota: null,
      firmas: [
        { rol: 'Entrega', nombre: traspaso.entregadoPor.name },
        { rol: 'Recibe', nombre: traspaso.recibidoPor.name },
      ],
    },
  };
}

/**
 * Comprobante de rendición enviada (RN-48): la rendición como se envió, con su tipo, su flujo y sus
 * niveles, los gastos enviados con su total y, si es final, el saldo no utilizado declarado. Sin
 * envío, la rendición no lo admite.
 */
async function comprobanteDeRendicion(rendicionId: string): Promise<DatosDelRegistro | null> {
  const rendicion = await db.rendicion.findUnique({
    where: { id: rendicionId },
    select: {
      tipo: true,
      enviadaEn: true,
      totalDeclarado: true,
      saldoNoUtilizadoDeclarado: true,
      unidadId: true,
      responsableId: true,
      unidad: { select: { codigo: true, nombre: true } },
      responsable: { select: { name: true, cargo: true } },
      tarjeta: { select: { identificador: true } },
      asignacion: { select: { folio: true } },
      flujo: { select: { nombre: true } },
    },
  });
  const { tipo, enviadaEn, totalDeclarado, flujo } = rendicion ?? {};
  if (!rendicion || !tipo || !enviadaEn || totalDeclarado == null || !flujo) return null;
  const niveles = await db.rendicionNivel.findMany({
    where: { rendicionId },
    orderBy: { orden: 'asc' },
    select: { orden: true, nombre: true },
  });
  // Los gastos que se enviaron: los vigentes de la rendición, con su categoría y su documento.
  const gastos = await db.gasto.findMany({
    where: { rendicionId, estado: { not: 'ANULADO' } },
    orderBy: [{ fechaUtilizacion: 'asc' }, { creadoEn: 'asc' }],
    select: {
      fechaUtilizacion: true,
      descripcion: true,
      monto: true,
      tipoDocumento: true,
      numeroDocumento: true,
      categoria: { select: { nombre: true } },
    },
  });
  const columnas = [
    NUMERO,
    { titulo: 'Fecha', derecha: false, expandir: false },
    { titulo: 'Descripción', derecha: false, expandir: true },
    { titulo: 'Categoría', derecha: false, expandir: false },
    { titulo: 'Documento', derecha: false, expandir: false },
    { titulo: 'Monto', derecha: true, expandir: false },
  ];
  const final = tipo === 'FINAL';
  return {
    unidadId: rendicion.unidadId,
    emisorId: rendicion.responsableId,
    contenido: {
      emisor: rendicion.responsable.name,
      secciones: [
        {
          titulo: 'Rendición',
          datos: [
            dato('Tipo', TIPOS_DE_RENDICION[tipo]),
            dato('Fecha y hora de envío', formatearFechaHora(enviadaEn)),
            dato('Tarjeta', rendicion.tarjeta.identificador),
            dato('Asignación', rendicion.asignacion.folio),
            dato('Unidad', unidad(rendicion.unidad)),
            dato('Rinde', persona(rendicion.responsable)),
          ],
        },
        {
          titulo: 'Revisión',
          datos: [
            dato('Flujo de aprobación', flujo.nombre),
            ...niveles.map((nivel) => dato(`Nivel ${nivel.orden}`, nivel.nombre)),
          ],
        },
        {
          titulo: 'Montos',
          datos: [
            dato('Total declarado', formatearMonto(totalDeclarado)),
            ...(final
              ? [
                  dato(
                    'Saldo no utilizado declarado',
                    formatearMonto(rendicion.saldoNoUtilizadoDeclarado ?? 0),
                  ),
                ]
              : []),
          ],
        },
      ],
      tabla: {
        titulo: 'Gastos enviados',
        columnas,
        filas: gastos.map((gasto, indice) => [
          String(indice + 1),
          formatearFechaCalendario(gasto.fechaUtilizacion),
          gasto.descripcion,
          gasto.categoria.nombre,
          gasto.numeroDocumento
            ? `${TIPOS_DE_DOCUMENTO[gasto.tipoDocumento]} ${gasto.numeroDocumento}`
            : TIPOS_DE_DOCUMENTO[gasto.tipoDocumento],
          formatearMonto(gasto.monto),
        ]),
        total: filaDelTotal(
          columnas.length,
          gastos.map((gasto) => gasto.monto),
          cantidadDeGastos,
        ),
      },
      nota: final
        ? `Rendición final: ${rendicion.responsable.name} declara que no habrá más gastos con esta tarjeta.`
        : 'Rendición parcial: la tarjeta admite nuevas rendiciones.',
      firmas: [],
    },
  };
}

function datosDelRegistro(solicitud: DocumentoPorEmitir): Promise<DatosDelRegistro | null> {
  switch (solicitud.plantilla) {
    case 'COMPROBANTE_ASIGNACION':
      return comprobanteDeAsignacion(solicitud.asignacionId);
    case 'ACTA_ENTREGA':
      return actaDeEntrega(solicitud.asignacionId);
    case 'COMPROBANTE_TRASPASO':
      return comprobanteDeTraspaso(solicitud.traspasoId);
    case 'COMPROBANTE_RENDICION':
      return comprobanteDeRendicion(solicitud.rendicionId);
  }
}

/** El registro del documento: su vínculo, y el tipo y el identificador para la bitácora. */
function registroDe(solicitud: DocumentoPorEmitir) {
  if ('asignacionId' in solicitud) {
    const id = solicitud.asignacionId;
    return { vinculo: { asignacionId: id }, entidadTipo: 'Asignacion', entidadId: id };
  }
  if ('traspasoId' in solicitud) {
    const id = solicitud.traspasoId;
    return { vinculo: { traspasoId: id }, entidadTipo: 'Traspaso', entidadId: id };
  }
  const id = solicitud.rendicionId;
  return { vinculo: { rendicionId: id }, entidadTipo: 'Rendicion', entidadId: id };
}

const vinculoDe = (solicitud: DocumentoPorEmitir) => registroDe(solicitud).vinculo;

async function yaEmitido(solicitud: DocumentoPorEmitir): Promise<boolean> {
  const documento = await db.documento.findFirst({
    where: { ...vinculoDe(solicitud), plantilla: solicitud.plantilla },
    select: { id: true },
  });
  return documento !== null;
}

/** «el comprobante de asignación ASG-2026-000001», para los eventos. */
const elDocumento = (plantilla: PlantillaDeDocumento, folio: string) =>
  `el ${PLANTILLAS_DE_DOCUMENTO[plantilla].titulo.toLowerCase()} ${folio}`;

/**
 * Genera el documento si su registro lo admite y todavía no existe: arma el contenido, dibuja el
 * PDF, lo guarda en el almacén y registra el documento con su evento, a nombre de la plataforma.
 * Devuelve null si ya existía o si el registro no lo admite (un acta sin entrega). Un error del
 * almacén o del motor se lanza: el registro sigue sin documento y se puede reintentar.
 */
export async function emitirDocumento(
  solicitud: DocumentoPorEmitir,
  ahora: Date = new Date(),
): Promise<DocumentoEmitido | null> {
  if (await yaEmitido(solicitud)) return null;
  const datos = await datosDelRegistro(solicitud);
  if (!datos) return null;

  const { plantilla, folio } = solicitud;
  const { APP_URL, ENTORNO } = entorno();
  const codigo = nuevoCodigoDeVerificacion();
  const direccion = new URL('/documentos/verificar', APP_URL);
  direccion.searchParams.set('codigo', codigo);
  const contenido: ContenidoDeDocumento = {
    formato: 1,
    plantilla,
    titulo: PLANTILLAS_DE_DOCUMENTO[plantilla].titulo,
    institucion: INSTITUCION,
    plataforma: PLATAFORMA,
    folio,
    codigo,
    urlDeVerificacion: direccion.toString(),
    emitidoEn: ahora.toISOString(),
    demo: ENTORNO === 'demo',
    ...datos.contenido,
  };
  const huella = huellaDelContenido(contenido);
  const archivo = await generarPdf(contenido, huella);
  const sha256 = huellaDelArchivo(archivo);
  const tipoDocumental = await db.itemCatalogo.findFirstOrThrow({
    where: {
      catalogo: { clave: 'TIPO_DOCUMENTAL' },
      codigo: PLANTILLAS_DE_DOCUMENTO[plantilla].tipoDocumental,
    },
    select: { id: true },
  });
  const clave = nuevaClaveDeAlmacen(ahora);
  await almacen().guardar(clave, archivo);

  try {
    return await db.$transaction(async (tx) => {
      const documento = await tx.documento.create({
        data: {
          tipoDocumentalId: tipoDocumental.id,
          origen: 'GENERADO',
          plantilla,
          ...vinculoDe(solicitud),
          nombreOriginal: nombreDelDocumento(plantilla, folio),
          mime: 'application/pdf',
          tamanoBytes: archivo.byteLength,
          sha256,
          claveAlmacen: clave,
          codigoVerificacion: codigo,
          contenido: aJson(contenido) as Prisma.InputJsonObject,
          huellaContenido: huella,
          unidadId: datos.unidadId,
          subidoPorId: datos.emisorId,
          subidoEn: ahora,
        },
        select: { id: true },
      });
      await registrarEnBitacora(tx, [
        eventoDeLaPlataforma('documentos', 'GENERAR', {
          descripcion: `Generó ${elDocumento(plantilla, folio)}`,
          entidadTipo: 'Documento',
          entidadId: documento.id,
          entidadFolio: folio,
          datosDespues: {
            documento: contenido.titulo,
            folio,
            codigoDeVerificacion: codigo,
            huellaDelContenido: huella,
            sha256,
          },
        }),
      ]);
      return { id: documento.id, codigo };
    });
  } catch (error) {
    // El documento no se guardó: su archivo no queda suelto en el almacén (docs/08-seguridad.md,
    // «Archivos sueltos»). Si no se puede borrar, se registra y sigue el error original.
    await eliminarArchivoSuelto(clave).catch((errorAlBorrar: unknown) => {
      registro.error(
        { err: errorAlBorrar, ...solicitud },
        'No se pudo borrar el archivo de un documento que no se guardó',
      );
    });
    // Otro proceso lo generó primero.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002' &&
      (await yaEmitido(solicitud))
    ) {
      return null;
    }
    throw error;
  }
}

export type ResultadoDeLaEmision = 'EMITIDO' | 'SIN_CAMBIOS' | 'ERROR';

/**
 * Genera el documento sin lanzar errores: si falla, lo deja en el registro del servidor y en la
 * bitácora, con resultado «Error», y el documento queda pendiente para el próximo intento.
 */
export async function emitirSinFallar(
  solicitud: DocumentoPorEmitir,
  ahora?: Date,
): Promise<ResultadoDeLaEmision> {
  try {
    return (await emitirDocumento(solicitud, ahora)) ? 'EMITIDO' : 'SIN_CAMBIOS';
  } catch (error) {
    const codigo = generarCodigoDeReferencia();
    registro.error({ err: error, codigo, ...solicitud }, 'No se pudo generar un documento');
    try {
      await db.$transaction((tx) =>
        registrarEnBitacora(tx, [
          {
            ...eventoDeLaPlataforma('documentos', 'GENERAR', {
              descripcion: `No se pudo generar ${elDocumento(solicitud.plantilla, solicitud.folio)}: se volverá a intentar en los próximos 10 minutos (código ${codigo})`,
              entidadTipo: registroDe(solicitud).entidadTipo,
              entidadId: registroDe(solicitud).entidadId,
              entidadFolio: solicitud.folio,
            }),
            resultado: 'ERROR',
          },
        ]),
      );
    } catch (errorDeBitacora) {
      registro.error(
        { err: errorDeBitacora, codigo },
        'No se pudo registrar en la bitácora el error de un documento',
      );
    }
    return 'ERROR';
  }
}

/**
 * Los documentos de una asignación, un traspaso o una rendición que todavía falten: lo que corre
 * después de registrar la asignación, su entrega o el traspaso, o de enviar la rendición. El acta
 * solo se genera con la entrega.
 */
export async function emitirDocumentosDe(
  registroConDocumentos:
    | { asignacionId: string; folio: string }
    | { traspasoId: string; folio: string }
    | { rendicionId: string; folio: string },
): Promise<void> {
  if ('traspasoId' in registroConDocumentos) {
    await emitirSinFallar({ plantilla: 'COMPROBANTE_TRASPASO', ...registroConDocumentos });
    return;
  }
  if ('rendicionId' in registroConDocumentos) {
    await emitirSinFallar({ plantilla: 'COMPROBANTE_RENDICION', ...registroConDocumentos });
    return;
  }
  await emitirSinFallar({ plantilla: 'COMPROBANTE_ASIGNACION', ...registroConDocumentos });
  await emitirSinFallar({ plantilla: 'ACTA_ENTREGA', ...registroConDocumentos });
}

/**
 * Genera los documentos que falten, de los registros más antiguos a los más nuevos: los de los
 * registros anteriores a T3.4 y los que fallaron. Corre al iniciar el servidor y cada 10 minutos
 * (`documentos.emitir_pendientes`, src/server/trabajos/documentos.ts). Cada uno se genera
 * una sola vez, aunque esto corra dos veces.
 */
export async function emitirDocumentosPendientes(
  limite = 2000,
): Promise<{ emitidos: number; fallidos: number }> {
  const asignaciones = await db.asignacion.findMany({
    where: { documentos: { none: { plantilla: 'COMPROBANTE_ASIGNACION' } } },
    orderBy: { fechaAsignacion: 'asc' },
    take: limite,
    select: { id: true, folio: true },
  });
  const entregadas = await db.asignacion.findMany({
    where: { fechaEntrega: { not: null }, documentos: { none: { plantilla: 'ACTA_ENTREGA' } } },
    orderBy: { fechaAsignacion: 'asc' },
    take: limite,
    select: { id: true, folio: true },
  });
  const traspasos = await db.traspaso.findMany({
    where: { documentos: { none: { plantilla: 'COMPROBANTE_TRASPASO' } } },
    orderBy: { fecha: 'asc' },
    take: limite,
    select: { id: true, folio: true },
  });
  const enviadas = await db.rendicion.findMany({
    where: {
      enviadaEn: { not: null },
      documentos: { none: { plantilla: 'COMPROBANTE_RENDICION' } },
    },
    orderBy: { enviadaEn: 'asc' },
    take: limite,
    select: { id: true, folio: true },
  });
  const pendientes: DocumentoPorEmitir[] = [
    ...traspasos.map((traspaso) => ({
      plantilla: 'COMPROBANTE_TRASPASO' as const,
      traspasoId: traspaso.id,
      folio: traspaso.folio,
    })),
    ...asignaciones.map((asignacion) => ({
      plantilla: 'COMPROBANTE_ASIGNACION' as const,
      asignacionId: asignacion.id,
      folio: asignacion.folio,
    })),
    ...entregadas.map((asignacion) => ({
      plantilla: 'ACTA_ENTREGA' as const,
      asignacionId: asignacion.id,
      folio: asignacion.folio,
    })),
    ...enviadas.map((rendicion) => ({
      plantilla: 'COMPROBANTE_RENDICION' as const,
      rendicionId: rendicion.id,
      folio: rendicion.folio,
    })),
  ];
  let emitidos = 0;
  let fallidos = 0;
  for (const solicitud of pendientes) {
    const resultado = await emitirSinFallar(solicitud);
    if (resultado === 'EMITIDO') emitidos += 1;
    if (resultado === 'ERROR') fallidos += 1;
  }
  return { emitidos, fallidos };
}

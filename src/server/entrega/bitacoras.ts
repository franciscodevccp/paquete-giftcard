import type { Prisma } from '@/generated/prisma/client';
import { TIPOS_DE_MOVIMIENTO } from '@/lib/estados-de-tarjeta';
import type { ClienteDeTransaccion } from '@/server/acciones/cliente';
import { COLUMNAS_DEL_ACCESO, COLUMNAS_DE_LA_FILA } from '@/server/consultas/auditoria';
import { COLUMNAS_DE_ACCESOS, COLUMNAS_DE_LA_BITACORA } from '@/server/exportaciones/columnas';
import type { ColumnaDeExcel } from '@/server/exportaciones/excel';

import type { Paquete } from './archivos';
import { fechaHoraDeChile, lineaCsv, lineaCsvNeutralizada } from './csv';

/**
 * Las bitácoras en la entrega de información (K.27): la bitácora de auditoría y el registro de
 * accesos completos, en CSV, con las mismas columnas y palabras que sus exportaciones desde la
 * plataforma (T1.6), y la trazabilidad de las tarjetas: cada movimiento, con los nombres de las
 * unidades y las personas. El resto del historial de cada registro (el de los tickets, por ejemplo)
 * va en el CSV de su tabla.
 */

export const RUTA_DE_LA_BITACORA = 'bitacoras/bitacora-de-auditoria.csv';
export const RUTA_DE_LOS_ACCESOS = 'bitacoras/registro-de-accesos.csv';
export const RUTA_DE_LOS_MOVIMIENTOS = 'bitacoras/movimientos-de-tarjetas.csv';

export const COLUMNAS_DE_LOS_MOVIMIENTOS = [
  'Fecha y hora',
  'Tarjeta',
  'Movimiento',
  'Estado anterior',
  'Estado nuevo',
  'Subestado',
  'Unidad de origen',
  'Unidad de destino',
  'Responsable de origen',
  'Responsable de destino',
  'Monto anterior',
  'Monto',
  'Motivo',
  'Detalle',
  'Referencia',
  'Registrado por',
] as const;

/** El registro al que apunta un movimiento, con el nombre que le da la plataforma. */
const REFERENCIAS: Readonly<Record<string, string>> = {
  Asignacion: 'Asignación',
  Traspaso: 'Traspaso de custodia',
  LoteCarga: 'Lote de carga',
  Rendicion: 'Rendición',
};

const SELECCION_DEL_MOVIMIENTO = {
  id: true,
  fecha: true,
  tarjetaId: true,
  tipo: true,
  estadoAnterior: true,
  estadoNuevo: true,
  subestadoId: true,
  unidadOrigenId: true,
  unidadDestinoId: true,
  responsableOrigenId: true,
  responsableDestinoId: true,
  montoAnterior: true,
  monto: true,
  motivoId: true,
  detalle: true,
  referenciaTipo: true,
  referenciaId: true,
  usuarioId: true,
} as const satisfies Prisma.MovimientoTarjetaSelect;

type MovimientoLeido = Prisma.MovimientoTarjetaGetPayload<{
  select: typeof SELECCION_DEL_MOVIMIENTO;
}>;

const FILAS_POR_LECTURA = 2_000;

const SELECCION_DE_LA_BITACORA = {
  ...COLUMNAS_DE_LA_FILA,
  agenteUsuario: true,
  datosAntes: true,
  datosDespues: true,
} as const satisfies Prisma.EventoAuditoriaSelect;

type EventoLeido = Prisma.EventoAuditoriaGetPayload<{ select: typeof SELECCION_DE_LA_BITACORA }>;
type AccesoLeido = Prisma.RegistroAccesoGetPayload<{ select: typeof COLUMNAS_DEL_ACCESO }>;

const FECHA_CALENDARIO = new Intl.DateTimeFormat('es-CL', {
  timeZone: 'UTC',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

function celda<F>(columna: ColumnaDeExcel<F>, fila: F): string | null {
  const valor = columna.valor(fila);
  if (valor === null) return null;
  if (valor instanceof Date) {
    // Una fecha sin hora llega a medianoche UTC; una fecha y hora se muestra en hora de Chile.
    return columna.formato === 'dia' ? FECHA_CALENDARIO.format(valor) : fechaHoraDeChile(valor);
  }
  return String(valor);
}

function lineas<F>(columnas: readonly ColumnaDeExcel<F>[], filas: readonly F[]): string {
  return filas
    .map((fila) => lineaCsvNeutralizada(columnas.map((columna) => celda(columna, fila))))
    .join('');
}

/** El folio de cada asignación, traspaso o rendición a la que apuntan los movimientos. */
async function foliosDe(
  tx: ClienteDeTransaccion,
  movimientos: readonly MovimientoLeido[],
): Promise<Map<string, string>> {
  const ids = (tipo: string) => [
    ...new Set(
      movimientos.flatMap((movimiento) =>
        movimiento.referenciaTipo === tipo && movimiento.referenciaId !== null
          ? [movimiento.referenciaId]
          : [],
      ),
    ),
  ];
  const folios = new Map<string, string>();
  const asignaciones = ids('Asignacion');
  if (asignaciones.length > 0) {
    const filas = await tx.asignacion.findMany({
      where: { id: { in: asignaciones } },
      select: { id: true, folio: true },
    });
    for (const { id, folio } of filas) folios.set(id, folio);
  }
  const traspasos = ids('Traspaso');
  if (traspasos.length > 0) {
    const filas = await tx.traspaso.findMany({
      where: { id: { in: traspasos } },
      select: { id: true, folio: true },
    });
    for (const { id, folio } of filas) folios.set(id, folio);
  }
  const rendiciones = ids('Rendicion');
  if (rendiciones.length > 0) {
    const filas = await tx.rendicion.findMany({
      where: { id: { in: rendiciones } },
      select: { id: true, folio: true },
    });
    for (const { id, folio } of filas) folios.set(id, folio);
  }
  return folios;
}

/**
 * La trazabilidad de las tarjetas: cada movimiento, en el orden en que ocurrió, con los nombres de
 * las unidades, las personas, los estados y los valores de catálogo. Las unidades, las personas y los
 * valores se leen enteros, porque son pocos; las tarjetas y los folios, por lote.
 */
async function entregarMovimientos(tx: ClienteDeTransaccion, paquete: Paquete): Promise<number> {
  const unidades = new Map(
    (await tx.unidadOrganizacional.findMany({ select: { id: true, nombre: true } })).map(
      (unidad) => [unidad.id, unidad.nombre],
    ),
  );
  const personas = new Map(
    (await tx.user.findMany({ select: { id: true, name: true } })).map((persona) => [
      persona.id,
      persona.name,
    ]),
  );
  const valores = new Map(
    (await tx.itemCatalogo.findMany({ select: { id: true, nombre: true } })).map((valor) => [
      valor.id,
      valor.nombre,
    ]),
  );
  const estados = new Map(
    (
      await tx.estadoConfig.findMany({
        where: { entidad: 'TARJETA' },
        select: { codigo: true, etiqueta: true },
      })
    ).map((estado) => [estado.codigo, estado.etiqueta]),
  );
  const nombre = (nombres: Map<string, string>, id: string | null) =>
    id === null ? null : (nombres.get(id) ?? id);
  const estado = (codigo: string | null) =>
    codigo === null ? null : (estados.get(codigo) ?? codigo);
  const monto = (valor: number | null) => (valor === null ? null : String(valor));

  const archivo = await paquete.abrir(RUTA_DE_LOS_MOVIMIENTOS);
  await archivo.escribir(lineaCsv([...COLUMNAS_DE_LOS_MOVIMIENTOS]));
  let total = 0;
  let ultimo: { fecha: Date; id: string } | null = null;
  for (;;) {
    const filas: MovimientoLeido[] = await tx.movimientoTarjeta.findMany({
      where:
        ultimo === null
          ? {}
          : {
              OR: [{ fecha: { gt: ultimo.fecha } }, { fecha: ultimo.fecha, id: { gt: ultimo.id } }],
            },
      orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
      take: FILAS_POR_LECTURA,
      select: SELECCION_DEL_MOVIMIENTO,
    });
    if (filas.length === 0) break;
    const tarjetas = new Map(
      (
        await tx.tarjeta.findMany({
          where: { id: { in: [...new Set(filas.map((fila) => fila.tarjetaId))] } },
          select: { id: true, identificador: true },
        })
      ).map((tarjeta) => [tarjeta.id, tarjeta.identificador]),
    );
    const folios = await foliosDe(tx, filas);
    await archivo.escribir(
      filas
        .map((movimiento) =>
          lineaCsvNeutralizada([
            fechaHoraDeChile(movimiento.fecha),
            tarjetas.get(movimiento.tarjetaId) ?? movimiento.tarjetaId,
            TIPOS_DE_MOVIMIENTO[movimiento.tipo] ?? movimiento.tipo,
            estado(movimiento.estadoAnterior),
            estado(movimiento.estadoNuevo),
            nombre(valores, movimiento.subestadoId),
            nombre(unidades, movimiento.unidadOrigenId),
            nombre(unidades, movimiento.unidadDestinoId),
            nombre(personas, movimiento.responsableOrigenId),
            nombre(personas, movimiento.responsableDestinoId),
            monto(movimiento.montoAnterior),
            monto(movimiento.monto),
            nombre(valores, movimiento.motivoId),
            movimiento.detalle,
            movimiento.referenciaTipo === null
              ? null
              : [
                  REFERENCIAS[movimiento.referenciaTipo] ?? movimiento.referenciaTipo,
                  folios.get(movimiento.referenciaId ?? '') ?? movimiento.referenciaId,
                ]
                  .filter(Boolean)
                  .join(' '),
            movimiento.usuarioId === null ? 'Sistema' : nombre(personas, movimiento.usuarioId),
          ]),
        )
        .join(''),
    );
    total += filas.length;
    const final = filas.at(-1);
    if (!final || filas.length < FILAS_POR_LECTURA) break;
    ultimo = { fecha: final.fecha, id: final.id };
  }
  await archivo.cerrar();
  return total;
}

export async function entregarBitacoras(
  tx: ClienteDeTransaccion,
  paquete: Paquete,
): Promise<{ eventos: number; accesos: number; movimientos: number }> {
  const bitacora = await paquete.abrir(RUTA_DE_LA_BITACORA);
  await bitacora.escribir(lineaCsv(COLUMNAS_DE_LA_BITACORA.map((columna) => columna.titulo)));
  let eventos = 0;
  let ultimoEvento: bigint | null = null;
  for (;;) {
    // El número del evento es el orden de la cadena.
    const filas: EventoLeido[] = await tx.eventoAuditoria.findMany({
      where: ultimoEvento === null ? {} : { id: { gt: ultimoEvento } },
      orderBy: { id: 'asc' },
      take: FILAS_POR_LECTURA,
      select: SELECCION_DE_LA_BITACORA,
    });
    await bitacora.escribir(lineas(COLUMNAS_DE_LA_BITACORA, filas));
    eventos += filas.length;
    const final = filas.at(-1);
    if (!final || filas.length < FILAS_POR_LECTURA) break;
    ultimoEvento = final.id;
  }
  await bitacora.cerrar();

  const registro = await paquete.abrir(RUTA_DE_LOS_ACCESOS);
  await registro.escribir(lineaCsv(COLUMNAS_DE_ACCESOS.map((columna) => columna.titulo)));
  let accesos = 0;
  let ultimoAcceso: { fecha: Date; id: string } | null = null;
  for (;;) {
    const filas: AccesoLeido[] = await tx.registroAcceso.findMany({
      where:
        ultimoAcceso === null
          ? {}
          : {
              OR: [
                { fecha: { gt: ultimoAcceso.fecha } },
                { fecha: ultimoAcceso.fecha, id: { gt: ultimoAcceso.id } },
              ],
            },
      orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
      take: FILAS_POR_LECTURA,
      select: COLUMNAS_DEL_ACCESO,
    });
    await registro.escribir(lineas(COLUMNAS_DE_ACCESOS, filas));
    accesos += filas.length;
    const final = filas.at(-1);
    if (!final || filas.length < FILAS_POR_LECTURA) break;
    ultimoAcceso = { fecha: final.fecha, id: final.id };
  }
  await registro.cerrar();

  const movimientos = await entregarMovimientos(tx, paquete);
  return { eventos, accesos, movimientos };
}

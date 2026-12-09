import type { Prisma } from '@/generated/prisma/client';
import { formatearEntero, formatearFechaHora } from '@/lib/formato';
import {
  claveDelMes,
  formatearDisponibilidad,
  formatearMinutos,
  nombreDelMes,
  PRIMER_ANIO_DE_INFORME,
  type EntradaDeInforme,
} from '@/lib/mantenciones';
import type { ClienteDeTransaccion, ContextoDeServicio } from '@/server/acciones/cliente';
import { eventoDeLaPlataforma, registrarEnBitacora } from '@/server/auditoria/bitacora';
import { medirDisponibilidad, type Medicion } from '@/server/consultas/mantenciones';
import {
  ANTECEDENTE_MAXIMO_DIAS,
  HUECO_TOLERADO_MINUTOS,
  META_DE_DISPONIBILIDAD,
  mesAnterior,
  mesDe,
  periodoDelMes,
  type Intervalo,
  type Mes,
} from '@/server/disponibilidad';
import { entorno } from '@/server/entorno';
import { ErrorDeValidacion } from '@/server/errores';
import { huellaDelContenido } from '@/server/pdf/autenticidad';
import type { ContenidoDelInforme } from '@/server/pdf/informe-de-disponibilidad';
import { exigirPermisoNacional } from '@/server/permisos/verificar';

/**
 * Informe mensual de disponibilidad (K.14, K.15; supuestos de T10.3 en
 * docs/05-reglas-de-negocio.md, sección 9). Uno por mes de Chile, con las cifras del monitor y las
 * mantenciones avisadas y autorizadas, y los textos del PDF tal como se imprimen. Lo genera la
 * tarea `disponibilidad.informe` el día 1 para el mes anterior, o soporte con «Generar informe». No
 * se rehace ni se borra. El PDF se arma al descargarlo (src/server/servicios/descarga-de-informes.ts):
 * así el proceso de trabajos, que corre la tarea, no carga el motor de PDF.
 */

/** Lapsos sin respuesta que se listan en el informe; los demás se cuentan. */
const CAIDAS_EN_EL_INFORME = 500;

function minutosEnTexto(minutos: number): string {
  return `${formatearEntero(minutos)} ${minutos === 1 ? 'minuto' : 'minutos'} (${formatearMinutos(minutos)})`;
}

/** Los textos del informe de un mes, como se imprimen. */
function contenidoDelInforme(
  mes: Mes,
  periodo: Intervalo,
  { disponibilidad, mantenciones }: Medicion,
  generadoPor: string | null,
  generadoEn: Date,
): ContenidoDelInforme {
  const {
    centesimas,
    cumpleMeta,
    medidoDesde,
    minutosDelPeriodo,
    minutosMedidos,
    minutosEnMantencion,
    minutosSinRespuesta,
    caidas,
  } = disponibilidad;
  const disponibles = minutosMedidos - minutosEnMantencion - minutosSinRespuesta;
  const resultado =
    medidoDesde === null
      ? 'Sin medición: el monitor no recibió respuesta de la plataforma en este mes.'
      : centesimas === null
        ? 'Sin cifra: todo el tiempo medido fue mantención avisada y autorizada.'
        : `${formatearDisponibilidad(centesimas)}: ${cumpleMeta ? 'cumple' : 'no cumple'} la meta de ${META_DE_DISPONIBILIDAD} %.`;
  return {
    titulo: 'Informe de disponibilidad del servicio',
    mes: nombreDelMes(mes),
    periodo: `Del ${formatearFechaHora(periodo.desde)} al ${formatearFechaHora(periodo.hasta)}, hora de Chile`,
    generado: `Generado el ${formatearFechaHora(generadoEn)} por ${generadoPor ?? 'la plataforma'}`,
    resultado,
    cifras: [
      { etiqueta: 'Disponibilidad', valor: formatearDisponibilidad(centesimas) },
      { etiqueta: 'Meta mensual', valor: `${META_DE_DISPONIBILIDAD} %` },
      {
        etiqueta: 'Resultado',
        valor: cumpleMeta === null ? 'Sin cifra' : cumpleMeta ? 'Cumple' : 'No cumple',
      },
      { etiqueta: 'Minutos del mes', valor: formatearEntero(minutosDelPeriodo) },
      {
        etiqueta: 'Medido desde',
        valor: medidoDesde ? formatearFechaHora(medidoDesde) : 'Sin medición',
      },
      { etiqueta: 'Minutos medidos', valor: formatearEntero(minutosMedidos) },
      {
        etiqueta: 'Mantenciones avisadas y autorizadas',
        valor: minutosEnTexto(minutosEnMantencion),
      },
      { etiqueta: 'Sin respuesta', valor: minutosEnTexto(minutosSinRespuesta) },
      { etiqueta: 'Con respuesta', valor: minutosEnTexto(disponibles) },
    ],
    caidas: caidas.slice(0, CAIDAS_EN_EL_INFORME).map(({ desde, hasta }) => ({
      desde: formatearFechaHora(desde),
      hasta: formatearFechaHora(hasta),
      duracion: formatearMinutos(Math.round((hasta.getTime() - desde.getTime()) / 60_000)),
    })),
    caidasOmitidas: Math.max(0, caidas.length - CAIDAS_EN_EL_INFORME),
    mantenciones: mantenciones.map(({ titulo, inicio, hasta, autorizadaPor }) => ({
      titulo,
      ventana: `Del ${formatearFechaHora(inicio)} al ${formatearFechaHora(hasta)}`,
      autorizadaPor,
    })),
    metodo: [
      'Un monitor externo consulta la plataforma cada minuto, y la plataforma guarda cada minuto en que respondió con la base de datos disponible.',
      'Disponibilidad: el tiempo con respuesta sobre el tiempo medido, sin contar las mantenciones avisadas y autorizadas. Se trunca a dos decimales y se compara con la meta sin redondear.',
      `Un hueco de hasta ${HUECO_TOLERADO_MINUTOS} minutos entre dos respuestas no es caída. Uno mayor es caída desde el minuto siguiente a la última respuesta.`,
      `Se mide desde el inicio del mes si el monitor respondió en los ${ANTECEDENTE_MAXIMO_DIAS} días anteriores; si no, desde su primera respuesta en el mes.`,
      'El tiempo en que el monitor no consultó cuenta como no disponible.',
    ],
    demo: entorno().ENTORNO === 'demo',
  };
}

type InformeCreado = { id: string; creado: boolean; centesimas: number | null };

/** Crea el informe del mes si no existe. Correrlo dos veces, o en dos procesos, no lo duplica. */
async function crearInforme(
  tx: ClienteDeTransaccion,
  mes: Mes,
  generadoPor: { id: string; nombre: string } | null,
  ahora: Date,
): Promise<InformeCreado> {
  const periodo = periodoDelMes(mes);
  const medicion = await medirDisponibilidad(tx, periodo);
  const contenido = contenidoDelInforme(mes, periodo, medicion, generadoPor?.nombre ?? null, ahora);
  const { disponibilidad } = medicion;
  const { count } = await tx.informeDisponibilidad.createMany({
    data: [
      {
        anio: mes.anio,
        mes: mes.mes,
        minutosDelMes: disponibilidad.minutosDelPeriodo,
        medidoDesde: disponibilidad.medidoDesde,
        minutosMedidos: disponibilidad.minutosMedidos,
        minutosMantencion: disponibilidad.minutosEnMantencion,
        minutosCaida: disponibilidad.minutosSinRespuesta,
        porcentajeCentesimas: disponibilidad.centesimas,
        cumpleMeta: disponibilidad.cumpleMeta,
        contenido,
        huellaContenido: huellaDelContenido(contenido),
        generadoEn: ahora,
        generadoPorId: generadoPor?.id ?? null,
      },
    ],
    skipDuplicates: true,
  });
  const informe = await tx.informeDisponibilidad.findUniqueOrThrow({
    where: { anio_mes: { anio: mes.anio, mes: mes.mes } },
    select: { id: true, porcentajeCentesimas: true },
  });
  return { id: informe.id, creado: count === 1, centesimas: informe.porcentajeCentesimas };
}

function datosDelInforme(mes: Mes, informe: InformeCreado, medicion?: Medicion) {
  return {
    mes: claveDelMes(mes),
    disponibilidad: formatearDisponibilidad(informe.centesimas),
    ...(medicion
      ? {
          minutosSinRespuesta: medicion.disponibilidad.minutosSinRespuesta,
          minutosEnMantencion: medicion.disponibilidad.minutosEnMantencion,
        }
      : {}),
  };
}

/** «aaaa-mm» a un mes, desde enero de 2000. */
function leerMes(texto: string): Mes {
  const [anio = 0, mes = 0] = texto.split('-').map(Number);
  if (anio < PRIMER_ANIO_DE_INFORME) {
    throw new ErrorDeValidacion({ mes: ['El informe existe desde enero de 2000.'] });
  }
  return { anio, mes };
}

/**
 * «Generar informe» de un mes que ya terminó y no tiene informe (K.15). Exige
 * `soporte.publicar_avisos` de alcance nacional.
 */
export async function generarInformeDeDisponibilidad(
  entrada: EntradaDeInforme,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, 'soporte.publicar_avisos');
  const mes = leerMes(entrada.mes);
  const ahora = new Date();
  if (periodoDelMes(mes).hasta > ahora) {
    throw new ErrorDeValidacion({
      mes: ['El mes todavía no termina: su informe se genera desde el día 1 del mes siguiente.'],
    });
  }
  const yaExiste = `El informe de ${nombreDelMes(mes)} ya existe: descárguelo de la lista.`;
  const existente = await ctx.tx.informeDisponibilidad.findUnique({
    where: { anio_mes: { anio: mes.anio, mes: mes.mes } },
    select: { id: true },
  });
  if (existente) throw new ErrorDeValidacion({ mes: [yaExiste] });

  const informe = await crearInforme(
    ctx.tx,
    mes,
    { id: ctx.usuario.id, nombre: ctx.usuario.nombre },
    ahora,
  );
  if (!informe.creado) throw new ErrorDeValidacion({ mes: [yaExiste] });
  ctx.anotarEvento({
    descripcion: `Generó el informe de disponibilidad de ${nombreDelMes(mes)}: ${formatearDisponibilidad(informe.centesimas)}`,
    entidadTipo: 'InformeDisponibilidad',
    entidadId: informe.id,
    entidadFolio: nombreDelMes(mes),
    datosDespues: datosDelInforme(mes, informe),
  });
  return { id: informe.id };
}

/**
 * Tarea `disponibilidad.informe`: el informe del mes anterior al de `franja`, si no existe, con su
 * evento de la plataforma en la misma transacción.
 */
export async function generarInformeDelMesAnterior(
  tx: ClienteDeTransaccion,
  franja: Date,
): Promise<Prisma.InputJsonObject> {
  const mes = mesAnterior(mesDe(franja));
  const existente = await tx.informeDisponibilidad.findUnique({
    where: { anio_mes: { anio: mes.anio, mes: mes.mes } },
    select: { id: true },
  });
  if (existente) return { mes: claveDelMes(mes), creado: false };

  const informe = await crearInforme(tx, mes, null, new Date());
  if (informe.creado) {
    await registrarEnBitacora(tx, [
      eventoDeLaPlataforma('soporte', 'GENERAR_INFORME', {
        descripcion: `Generó el informe de disponibilidad de ${nombreDelMes(mes)}: ${formatearDisponibilidad(informe.centesimas)}`,
        entidadTipo: 'InformeDisponibilidad',
        entidadId: informe.id,
        entidadFolio: nombreDelMes(mes),
        datosDespues: datosDelInforme(mes, informe),
      }),
    ]);
  }
  return {
    mes: claveDelMes(mes),
    creado: informe.creado,
    disponibilidad: formatearDisponibilidad(informe.centesimas),
  };
}

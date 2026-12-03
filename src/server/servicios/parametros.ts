import type { EdicionDeParametro } from '@/lib/configuracion';
import type { ContextoDeServicio } from '@/server/acciones/cliente';
import {
  definicionDeParametro,
  esValorValido,
  leerValorEscrito,
  REGLAS_ENTRE_PARAMETROS,
  textoDelValor,
  type ClaveDeParametro,
  type LectorDeValores,
} from '@/server/configuracion/parametros';
import {
  ErrorDeConflicto,
  ErrorDeNegocio,
  ErrorDeValidacion,
  ErrorNoEncontrado,
} from '@/server/errores';
import { leerParametros } from '@/server/parametros';
import { exigirPermisoNacional } from '@/server/permisos/verificar';

/**
 * Parámetros de la plataforma (L.1, L.4, J.12; docs/05-reglas-de-negocio.md, sección 11). Valen para
 * toda la institución: editarlos exige `admin.parametros` con alcance nacional. El valor nuevo rige
 * desde la operación siguiente, porque quien usa un parámetro lo lee de la base en cada uso
 * (src/server/parametros.ts), y el cambio queda en la bitácora con el valor anterior y el nuevo.
 */

const PERMISO = 'admin.parametros';

export async function editarParametro(
  entrada: EdicionDeParametro,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  const parametro = await ctx.tx.parametro.findUnique({ where: { id: entrada.id } });
  if (!parametro) throw new ErrorNoEncontrado(`Parámetro ${entrada.id} inexistente`);
  const definicion = definicionDeParametro(parametro.clave);
  if (!definicion) throw new ErrorNoEncontrado(`Parámetro ${parametro.clave} sin definición`);
  if (definicion.editable === false) {
    throw new ErrorDeNegocio('Este parámetro se muestra, pero no se cambia desde la plataforma.');
  }

  const leido = leerValorEscrito(definicion, entrada.valor);
  if ('error' in leido) throw new ErrorDeValidacion({ valor: [leido.error] });
  const anterior = esValorValido(definicion, parametro.valor)
    ? parametro.valor
    : definicion.inicial;
  if (leido.valor === anterior) return { id: parametro.id };

  // Las reglas que unen este parámetro con otro se revisan con el valor vigente del otro.
  const clave = parametro.clave as ClaveDeParametro;
  const reglas = REGLAS_ENTRE_PARAMETROS.filter(({ claves }) => claves.includes(clave));
  if (reglas.length > 0) {
    const vigentes: Record<string, unknown> = await leerParametros(
      [...new Set(reglas.flatMap(({ claves }) => claves))],
      ctx.tx,
    );
    const valor = ((otra: ClaveDeParametro) =>
      otra === clave ? leido.valor : vigentes[otra]) as LectorDeValores;
    const incumplida = reglas.find((regla) => !regla.cumple(valor));
    if (incumplida) throw new ErrorDeValidacion({ valor: [incumplida.mensaje] });
  }

  const { count } = await ctx.tx.parametro.updateMany({
    where: { id: parametro.id, version: entrada.version },
    data: {
      valor: leido.valor,
      version: { increment: 1 },
      actualizadoPorId: ctx.usuario.id,
      actualizadoEn: new Date(),
    },
  });
  if (count === 0) {
    throw new ErrorDeConflicto(`Parámetro ${parametro.clave}, versión ${entrada.version}`);
  }

  ctx.anotarEvento({
    descripcion: `Cambió el parámetro «${definicion.nombre}» de ${textoDelValor(definicion, anterior)} a ${textoDelValor(definicion, leido.valor)}`,
    entidadTipo: 'Parametro',
    entidadId: parametro.id,
    entidadFolio: parametro.clave,
    datosAntes: { valor: anterior },
    datosDespues: { valor: leido.valor },
  });
  return { id: parametro.id };
}

import { timingSafeEqual } from 'node:crypto';

/**
 * Revisión de salud de la plataforma (docs/07-arquitectura-y-stack.md, «Despliegue»). La consultan
 * el monitor externo cada minuto (K.14) y el despliegue antes de dar por buena una versión.
 */

export type InformeDeSalud = {
  estado: 'ok' | 'error';
  /** El detalle solo se entrega a quien presenta el token del monitor. */
  baseDeDatos?: 'ok' | 'error';
  version?: string;
  milisegundos?: number;
};

/** ¿La cabecera `Authorization` trae el token del monitor? Compara en tiempo constante. */
export function tokenDelMonitorValido(autorizacion: string | null, token: string): boolean {
  const recibido = Buffer.from(autorizacion?.replace(/^Bearer\s+/i, '') ?? '');
  const esperado = Buffer.from(token);
  return recibido.length === esperado.length && timingSafeEqual(recibido, esperado);
}

function conPlazo(promesa: Promise<unknown>, milisegundos: number): Promise<unknown> {
  return new Promise((resolver, rechazar) => {
    const plazo = setTimeout(
      () => rechazar(new Error('La base no respondió a tiempo')),
      milisegundos,
    );
    promesa.then(
      (valor) => {
        clearTimeout(plazo);
        resolver(valor);
      },
      (error: unknown) => {
        clearTimeout(plazo);
        rechazar(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

type OpcionesDeRevision = {
  /** Consulta mínima a la base; falla si la base no responde. */
  comprobarBase: () => Promise<unknown>;
  detallado: boolean;
  version: string;
  /** Tiempo máximo para la base. Una base que no contesta cuenta como caída. */
  esperaMaxima?: number;
};

export async function revisarSalud({
  comprobarBase,
  detallado,
  version,
  esperaMaxima = 3000,
}: OpcionesDeRevision): Promise<{ codigo: 200 | 503; informe: InformeDeSalud; falla?: unknown }> {
  const inicio = performance.now();
  let falla: unknown;
  try {
    await conPlazo(comprobarBase(), esperaMaxima);
  } catch (error) {
    falla = error;
  }

  const estado = falla === undefined ? 'ok' : 'error';
  const informe: InformeDeSalud = detallado
    ? {
        estado,
        baseDeDatos: estado,
        version,
        milisegundos: Math.round(performance.now() - inicio),
      }
    : { estado };
  return { codigo: estado === 'ok' ? 200 : 503, informe, falla };
}

import { createHash } from 'node:crypto';

/**
 * Huellas de la bitácora (docs/04-modelo-de-datos.md, «EventoAuditoria»; docs/08-seguridad.md,
 * sección 7). La huella de un evento es el SHA-256 del JSON canónico de sus campos, con la huella
 * del evento anterior incluida: cambiar, borrar o intercalar un evento rompe la cadena.
 */

/** Valor JSON puro: lo que PostgreSQL guarda en una columna `jsonb` y devuelve al leerla. */
export type ValorJson =
  | null
  | boolean
  | number
  | string
  | readonly ValorJson[]
  | { readonly [clave in string]?: ValorJson };

function esLista(valor: ValorJson): valor is readonly ValorJson[] {
  return Array.isArray(valor);
}

/**
 * Lleva un valor a JSON puro, como quedará en la base: las fechas pasan a texto ISO y las claves
 * con `undefined` desaparecen. La huella se calcula sobre este valor, el mismo que se guarda.
 */
export function aJson(valor: unknown): ValorJson {
  if (valor === undefined) return null;
  return JSON.parse(JSON.stringify(valor)) as ValorJson;
}

/** JSON canónico: claves en orden y sin espacios. Un mismo valor da siempre el mismo texto. */
export function jsonCanonico(valor: ValorJson): string {
  if (esLista(valor)) return `[${valor.map(jsonCanonico).join(',')}]`;
  if (valor !== null && typeof valor === 'object') {
    const pares = Object.keys(valor)
      .sort()
      .map((clave) => `${JSON.stringify(clave)}:${jsonCanonico(valor[clave] ?? null)}`);
    return `{${pares.join(',')}}`;
  }
  return JSON.stringify(valor);
}

/** Campos de un evento que entran en su huella: todos, salvo el identificador y la huella. */
export type ContenidoDeEvento = {
  fecha: Date;
  usuarioId: string | null;
  usuarioNombre: string | null;
  rolNombre: string | null;
  modulo: string;
  accion: string;
  entidadTipo: string | null;
  entidadId: string | null;
  entidadFolio: string | null;
  descripcion: string;
  /** Null si el evento no lleva valores. */
  datosAntes: ValorJson;
  datosDespues: ValorJson;
  resultado: string;
  ip: string | null;
  agenteUsuario: string | null;
};

/** Huella de un evento encadenada a la del anterior (null si es el primero): SHA-256 en hexadecimal. */
export function calcularHuella(contenido: ContenidoDeEvento, hashAnterior: string | null): string {
  const texto = jsonCanonico({
    hashAnterior,
    fecha: contenido.fecha.toISOString(),
    usuarioId: contenido.usuarioId,
    usuarioNombre: contenido.usuarioNombre,
    rolNombre: contenido.rolNombre,
    modulo: contenido.modulo,
    accion: contenido.accion,
    entidadTipo: contenido.entidadTipo,
    entidadId: contenido.entidadId,
    entidadFolio: contenido.entidadFolio,
    descripcion: contenido.descripcion,
    datosAntes: contenido.datosAntes,
    datosDespues: contenido.datosDespues,
    resultado: contenido.resultado,
    ip: contenido.ip,
    agenteUsuario: contenido.agenteUsuario,
  });
  return createHash('sha256').update(texto, 'utf8').digest('hex');
}

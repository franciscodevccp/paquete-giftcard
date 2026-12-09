/**
 * Error del respaldo con un mensaje para quien lo opera: un volcado vacío, un respaldo que no se
 * puede autenticar o uno que no existe. Nunca lleva la clave ni el contenido del respaldo.
 */
export class ErrorDeRespaldo extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ErrorDeRespaldo';
  }
}

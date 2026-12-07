/**
 * RUT chileno (docs/05-reglas-de-negocio.md, sección 12): se valida con su dígito verificador, se
 * guarda sin puntos y con guion («76123456-0») y se muestra con puntos («76.123.456-0»).
 */

/** Dígito verificador de un cuerpo de RUT: módulo 11 con la serie 2 a 7. */
export function digitoVerificador(cuerpo: number): string {
  let suma = 0;
  let factor = 2;
  for (let resto = cuerpo; resto > 0; resto = Math.floor(resto / 10)) {
    suma += (resto % 10) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const digito = 11 - (suma % 11);
  if (digito === 11) return '0';
  if (digito === 10) return 'K';
  return String(digito);
}

/**
 * Lee un RUT escrito con o sin puntos, guion y espacios («76.123.456-0», «76123456-0», «761234560»)
 * y devuelve la forma que se guarda: «76123456-0». Null si el dígito verificador no corresponde.
 */
export function normalizarRut(texto: string): string | null {
  const limpio = texto.replace(/[.\s-]/g, '').toUpperCase();
  const partes = /^([1-9]\d{0,7})([0-9K])$/.exec(limpio);
  if (!partes) return null;
  const [, cuerpo = '', digito] = partes;
  return digitoVerificador(Number(cuerpo)) === digito ? `${cuerpo}-${digito}` : null;
}

/** RUT guardado («76123456-0») con puntos: «76.123.456-0». */
export function formatearRut(rut: string): string {
  const [cuerpo = '', digito = ''] = rut.split('-');
  return `${cuerpo.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}-${digito}`;
}

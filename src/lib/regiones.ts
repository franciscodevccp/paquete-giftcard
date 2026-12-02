/**
 * Las 16 regiones de Chile, de norte a sur, con su código oficial (docs/04-modelo-de-datos.md,
 * `UnidadOrganizacional.regionCodigo`). Cada dirección regional del Servicio corresponde a una.
 */
export const REGIONES = [
  { codigo: '15', nombre: 'Arica y Parinacota', alias: ['Arica'] },
  { codigo: '01', nombre: 'Tarapacá' },
  { codigo: '02', nombre: 'Antofagasta' },
  { codigo: '03', nombre: 'Atacama' },
  { codigo: '04', nombre: 'Coquimbo' },
  { codigo: '05', nombre: 'Valparaíso' },
  {
    codigo: '13',
    nombre: 'Metropolitana de Santiago',
    alias: ['Metropolitana', 'RM', 'Santiago'],
    direccion: 'Dirección Regional Metropolitana',
  },
  {
    codigo: '06',
    nombre: "Libertador General Bernardo O'Higgins",
    alias: ["O'Higgins", "Libertador Bernardo O'Higgins"],
    del: true,
  },
  { codigo: '07', nombre: 'Maule', del: true },
  { codigo: '16', nombre: 'Ñuble' },
  { codigo: '08', nombre: 'Biobío', alias: ['Bío Bío', 'Bío-Bío'], del: true },
  { codigo: '09', nombre: 'La Araucanía', alias: ['Araucanía'] },
  { codigo: '14', nombre: 'Los Ríos' },
  { codigo: '10', nombre: 'Los Lagos' },
  { codigo: '11', nombre: 'Aysén del General Carlos Ibáñez del Campo', alias: ['Aysén', 'Aisén'] },
  { codigo: '12', nombre: 'Magallanes y de la Antártica Chilena', alias: ['Magallanes'] },
] as const;

export type CodigoDeRegion = (typeof REGIONES)[number]['codigo'];

export const CODIGOS_DE_REGION = REGIONES.map((region) => region.codigo) as [
  CodigoDeRegion,
  ...CodigoDeRegion[],
];

export function nombreDeRegion(codigo: string | null | undefined): string | null {
  return REGIONES.find((region) => region.codigo === codigo)?.nombre ?? null;
}

/**
 * Nombre de la dirección regional del Servicio en la región: «Dirección Regional del Biobío». La de
 * la Región Metropolitana tiene nombre propio.
 */
export function nombreDeDireccionRegional(codigo: CodigoDeRegion): string {
  const region = REGIONES.find((candidata) => candidata.codigo === codigo);
  if (!region) throw new Error(`Región desconocida: ${codigo}`);
  if ('direccion' in region) return region.direccion;
  return `Dirección Regional ${'del' in region ? 'del' : 'de'} ${region.nombre}`;
}

/**
 * Código de la región escrita en un archivo de carga: su código («8» o «08»), su nombre o un nombre
 * corriente («Región del Biobío», «Región Metropolitana», «RM»), sin importar mayúsculas ni tildes.
 */
export function regionDesdeTexto(texto: string): CodigoDeRegion | null {
  const limpio = normalizarTexto(texto).replace(/^region (del |de )?/, '');
  if (!limpio) return null;
  if (/^\d{1,2}$/.test(limpio)) {
    const codigo = limpio.padStart(2, '0');
    return REGIONES.find((region) => region.codigo === codigo)?.codigo ?? null;
  }
  const region = REGIONES.find((candidata) =>
    [candidata.nombre, ...('alias' in candidata ? candidata.alias : [])].some(
      (nombre) => normalizarTexto(nombre) === limpio,
    ),
  );
  return region?.codigo ?? null;
}

/** Texto en minúsculas, sin tildes ni espacios sobrantes, para comparar. */
export function normalizarTexto(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[’‘]/g, "'")
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

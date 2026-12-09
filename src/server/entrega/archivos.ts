import { createHash, type Hash } from 'node:crypto';
import { once } from 'node:events';
import { createWriteStream, type WriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

/**
 * Archivos del paquete de la entrega de información (K.23): cada archivo se escribe una sola vez,
 * nunca reemplaza otro, y lleva su tamaño y su huella SHA-256 al índice de archivos, que se calcula
 * mientras se escribe.
 */

/** Un archivo del paquete, con la ruta dentro de él (separada con `/`), su tamaño y su huella. */
export type ArchivoDelPaquete = { ruta: string; bytes: number; sha256: string };

export class ArchivoEnEscritura {
  private readonly huella: Hash = createHash('sha256');
  private bytes = 0;

  constructor(
    private readonly paquete: Paquete,
    readonly ruta: string,
    private readonly flujo: WriteStream,
  ) {}

  async escribir(contenido: string | Uint8Array): Promise<void> {
    const parte = typeof contenido === 'string' ? Buffer.from(contenido, 'utf8') : contenido;
    if (parte.length === 0) return;
    this.huella.update(parte);
    this.bytes += parte.length;
    if (!this.flujo.write(parte)) await once(this.flujo, 'drain');
  }

  async cerrar(): Promise<ArchivoDelPaquete> {
    const cerrado = once(this.flujo, 'close');
    this.flujo.end();
    await cerrado;
    const archivo = { ruta: this.ruta, bytes: this.bytes, sha256: this.huella.digest('hex') };
    this.paquete.registrar(archivo);
    return archivo;
  }
}

export class Paquete {
  private readonly archivos: ArchivoDelPaquete[] = [];

  private constructor(readonly raiz: string) {}

  /** Crea la carpeta del paquete. Si ya existe, falla sin tocarla. */
  static async crear(raiz: string): Promise<Paquete> {
    await mkdir(path.dirname(raiz), { recursive: true });
    try {
      await mkdir(raiz);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
        throw new Error(
          `La carpeta ${raiz} ya existe y la entrega no la reemplaza: use otro destino o espere al minuto siguiente.`,
          { cause: error },
        );
      }
      throw error;
    }
    return new Paquete(raiz);
  }

  async abrir(ruta: string): Promise<ArchivoEnEscritura> {
    const destino = this.ubicar(ruta);
    await mkdir(path.dirname(destino), { recursive: true });
    // `wx`: si el archivo ya existe, falla en lugar de reemplazarlo.
    const flujo = createWriteStream(destino, { flags: 'wx' });
    await once(flujo, 'open');
    return new ArchivoEnEscritura(this, ruta, flujo);
  }

  async escribir(ruta: string, contenido: string | Uint8Array): Promise<ArchivoDelPaquete> {
    const archivo = await this.abrir(ruta);
    await archivo.escribir(contenido);
    return archivo.cerrar();
  }

  registrar(archivo: ArchivoDelPaquete): void {
    this.archivos.push(archivo);
  }

  /** Los archivos escritos hasta ahora, en el orden en que se cerraron. */
  get escritos(): readonly ArchivoDelPaquete[] {
    return this.archivos;
  }

  private ubicar(ruta: string): string {
    const partes = ruta.split('/');
    if (partes.some((parte) => parte === '' || parte === '.' || parte === '..')) {
      throw new Error(`Ruta inválida dentro del paquete: ${ruta}`);
    }
    return path.join(this.raiz, ...partes);
  }
}

/** Caracteres que un nombre de archivo no puede llevar en Windows, macOS o Linux. */
const RESERVADOS = /[<>:"/\\|?*\u0000-\u001f\u007f]/g;

/** Nombres que Windows reserva para sus dispositivos, con o sin extensión. */
const DISPOSITIVOS_DE_WINDOWS = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;

const LARGO_MAXIMO_DEL_NOMBRE = 120;

/**
 * Un nombre de archivo o de carpeta que sirve en cualquier sistema: sin separadores, caracteres
 * reservados ni puntos o espacios al final, de hasta 120 caracteres y conservando la extensión.
 */
export function nombreSeguro(nombre: string, porOmision = 'archivo'): string {
  let limpio = nombre
    .normalize('NFC')
    .replace(RESERVADOS, '_')
    .trim()
    .replace(/[. ]+$/, '');
  if (limpio === '') limpio = porOmision;
  if (DISPOSITIVOS_DE_WINDOWS.test(limpio)) limpio = `${porOmision}-${limpio}`;
  if (limpio.length > LARGO_MAXIMO_DEL_NOMBRE) {
    const punto = limpio.lastIndexOf('.');
    const extension = punto > 0 && limpio.length - punto <= 10 ? limpio.slice(punto) : '';
    limpio = `${limpio.slice(0, LARGO_MAXIMO_DEL_NOMBRE - extension.length)}${extension}`;
  }
  return limpio;
}

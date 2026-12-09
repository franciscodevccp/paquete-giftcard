/**
 * Tipos de `pdfmake` 0.3.15, que no trae los suyos (docs/07-arquitectura-y-stack.md, «Trampas
 * conocidas»). Declaran solo lo que usan el motor de PDF (src/server/pdf/motor.ts) y las
 * exportaciones en PDF (src/server/exportaciones/pdf.ts). El paquete es CommonJS: exporta una única
 * instancia del motor.
 */
declare module 'pdfmake' {
  /** Un nodo del contenido: texto, pila, columnas, tabla, QR o dibujo, con su estilo. */
  export type NodoDePdf = string | readonly NodoDePdf[] | { readonly [clave: string]: unknown };

  export type DefinicionDePdf = {
    pageSize?: string;
    pageOrientation?: 'portrait' | 'landscape';
    pageMargins?: readonly [number, number, number, number];
    language?: string;
    info?: {
      title?: string;
      author?: string;
      subject?: string;
      creator?: string;
      producer?: string;
      creationDate?: Date;
      modDate?: Date;
    };
    defaultStyle?: Record<string, unknown>;
    header?: NodoDePdf;
    footer?: (pagina: number, total: number) => NodoDePdf;
    content: NodoDePdf;
  };

  export type FuenteDePdf = {
    normal: Buffer;
    bold: Buffer;
    italics: Buffer;
    bolditalics: Buffer;
  };

  export type DocumentoDePdf = { getBuffer(): Promise<Buffer> };

  const pdfmake: {
    setFonts(fuentes: Record<string, FuenteDePdf>): void;
    /** Decide si el documento puede cargar una URL. */
    setUrlAccessPolicy(politica: (url: string) => boolean): void;
    /** Decide si el documento puede leer un archivo local. */
    setLocalAccessPolicy(politica: (ruta: string) => boolean): void;
    createPdf(definicion: DefinicionDePdf): DocumentoDePdf;
  };
  export default pdfmake;
}

declare module 'pdfmake/build/vfs_fonts.js' {
  /** Las fuentes Roboto que trae el paquete, en base 64, por nombre de archivo. */
  const archivos: Readonly<Record<string, string>>;
  export default archivos;
}

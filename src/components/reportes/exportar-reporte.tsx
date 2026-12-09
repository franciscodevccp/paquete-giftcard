import { BotonExportar } from '@/components/comunes/boton-exportar';

/** Una exportación del reporte: su dirección y, si no se puede, por qué. */
export type ExportacionDeReporte = { href: string; motivo: string | null };

const ID_DEL_MOTIVO = { excel: 'motivo-de-exportacion-excel', pdf: 'motivo-de-exportacion-pdf' };

/**
 * «Exportar a Excel» y «Exportar a PDF» de un reporte (H.12, H.13): descargan el reporte con los
 * parámetros de la pantalla. Un botón que no se puede usar queda desactivado y se explica por qué;
 * si los dos comparten el motivo, como un reporte sin filas, se dice una sola vez.
 */
export function ExportarReporte({
  excel,
  pdf,
}: {
  excel: ExportacionDeReporte;
  pdf: ExportacionDeReporte;
}) {
  const mismoMotivo = excel.motivo !== null && excel.motivo === pdf.motivo;
  const motivos = [
    ...(excel.motivo ? [{ id: ID_DEL_MOTIVO.excel, texto: excel.motivo }] : []),
    ...(pdf.motivo && !mismoMotivo ? [{ id: ID_DEL_MOTIVO.pdf, texto: pdf.motivo }] : []),
  ];
  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <div className="flex flex-wrap gap-2">
        <BotonExportar
          href={excel.href}
          motivoDeshabilitado={excel.motivo}
          idDelMotivo={ID_DEL_MOTIVO.excel}
        />
        <BotonExportar
          href={pdf.href}
          motivoDeshabilitado={pdf.motivo}
          idDelMotivo={mismoMotivo ? ID_DEL_MOTIVO.excel : ID_DEL_MOTIVO.pdf}
          texto="Exportar a PDF"
          mensajeDeExito="Se descargó el archivo PDF."
        />
      </div>
      {motivos.map((motivo) => (
        <p
          key={motivo.id}
          id={motivo.id}
          className="max-w-xs text-xs text-muted-foreground sm:text-right"
        >
          {motivo.texto}
        </p>
      ))}
    </div>
  );
}

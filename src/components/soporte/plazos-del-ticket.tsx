import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { formatearFechaHora } from '@/lib/formato';
import { INDICADORES_DE_PLAZO, type PlazoDelTicket } from '@/lib/niveles-de-servicio';

/**
 * «Niveles de servicio» del detalle de un ticket (K.8, K.10 a K.13; RN-116 a RN-119): el plazo
 * máximo de respuesta y de solución de su nivel, cuándo vence cada uno y si se cumplió. Los plazos
 * cuentan en el horario de atención, de lunes a viernes y sin feriados.
 */
export function PlazosDelTicket({
  plazos,
  horario,
}: {
  plazos: { respuesta: PlazoDelTicket; solucion: PlazoDelTicket } | null;
  horario: { inicio: string; fin: string };
}) {
  const filas = plazos
    ? [
        { nombre: 'Respuesta', ...plazos.respuesta },
        { nombre: 'Solución', ...plazos.solucion },
      ]
    : [];

  return (
    <section aria-labelledby="niveles-de-servicio" className="max-w-4xl space-y-2">
      <h2 id="niveles-de-servicio" className="text-lg font-semibold">
        Niveles de servicio
      </h2>
      {plazos ? (
        <>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <caption className="sr-only">Plazos de respuesta y de solución del ticket</caption>
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Plazo
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Máximo
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Vence
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Cumplimiento
                  </th>
                </tr>
              </thead>
              <tbody>
                {filas.map((fila) => (
                  <tr key={fila.nombre} className="border-b last:border-0">
                    <th scope="row" className="px-3 py-2 text-left font-medium">
                      {fila.nombre}
                    </th>
                    <td className="px-3 py-2">{fila.plazo}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {formatearFechaHora(fila.vence)}
                    </td>
                    <td className="px-3 py-2">
                      <EtiquetaEstado
                        etiqueta={INDICADORES_DE_PLAZO[fila.indicador].etiqueta}
                        tono={INDICADORES_DE_PLAZO[fila.indicador].tono}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-muted-foreground">
            Los plazos cuentan en horario hábil: de lunes a viernes, de {horario.inicio} a{' '}
            {horario.fin}, sin feriados. Si el ticket se registró fuera de ese horario, cuentan
            desde la apertura siguiente.
          </p>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          Este ticket se registró antes de la tabla de niveles de servicio y no tiene vencimientos.
        </p>
      )}
    </section>
  );
}

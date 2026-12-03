import { ShieldAlert, ShieldCheck, ShieldQuestion } from 'lucide-react';

import { formatearEntero, formatearFechaHora } from '@/lib/formato';
import type { MotivoDeAlteracion } from '@/server/auditoria/cadena';
import type { UltimaVerificacion } from '@/server/consultas/auditoria';

const MOTIVOS: Record<MotivoDeAlteracion, (evento: string | null) => string> = {
  HUELLA_ALTERADA: (evento) =>
    `El evento N.° ${evento ?? '?'} ya no coincide con su huella: sus datos cambiaron después de registrarse.`,
  ENLACE_ROTO: (evento) =>
    `La cadena se corta en el evento N.° ${evento ?? '?'}: antes de él se borró, se agregó o se reescribió un evento.`,
  FINAL_DISTINTO: () =>
    'El final de la bitácora no coincide con el último evento que registró la plataforma: faltan eventos.',
};

function eventos(cantidad: number): string {
  return cantidad === 1 ? '1 evento' : `${formatearEntero(cantidad)} eventos`;
}

/**
 * Resultado de la última verificación diaria de la cadena de huellas (J.13, K.22), arriba de la
 * bitácora. Si la cadena está alterada, lo anuncia como alerta.
 */
export function AvisoDeVerificacion({ verificacion }: { verificacion: UltimaVerificacion | null }) {
  if (!verificacion) {
    return (
      <section
        aria-label="Verificación de la cadena de huellas"
        className="flex gap-3 rounded-lg border p-4 text-sm"
      >
        <ShieldQuestion className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        <p>
          La cadena de huellas de la bitácora todavía no se ha verificado. La verificación corre
          todos los días a la 01:30.
        </p>
      </section>
    );
  }

  const { fecha, resultado } = verificacion;
  if (resultado.integra) {
    return (
      <section
        aria-label="Verificación de la cadena de huellas"
        className="flex gap-3 rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-900"
      >
        <ShieldCheck className="size-5 shrink-0" aria-hidden />
        <p>
          <span className="font-semibold">Cadena de huellas íntegra.</span> La verificación del{' '}
          {formatearFechaHora(fecha)} recorrió {eventos(resultado.eventos)} y ninguno fue alterado.
        </p>
      </section>
    );
  }

  return (
    <section
      aria-label="Verificación de la cadena de huellas"
      role="alert"
      className="flex gap-3 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900"
    >
      <ShieldAlert className="size-5 shrink-0" aria-hidden />
      <div className="space-y-1">
        <p className="font-semibold">La cadena de huellas de la bitácora está alterada.</p>
        <p>
          {resultado.motivo
            ? MOTIVOS[resultado.motivo](resultado.primerEventoAlterado)
            : 'Un evento no coincide con la cadena.'}
        </p>
        <p>
          Verificación del {formatearFechaHora(fecha)}: {eventos(resultado.eventos)} en orden antes
          de la alteración. Informe al administrador de la plataforma.
        </p>
      </div>
    </section>
  );
}

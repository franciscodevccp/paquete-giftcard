import { EtiquetaEstado, type TonoDeEstado } from '@/components/comunes/etiqueta-estado';
import {
  EVENTOS_DE_ACCESO,
  nombreDe,
  nombreDelRegistro,
  RESULTADOS_DEL_EVENTO,
} from '@/lib/auditoria';
import type { FilaDeEvento } from '@/server/consultas/auditoria';

/** Piezas de las tablas de la bitácora, del historial de las fichas y del registro de accesos. */

const TONOS_DEL_RESULTADO: Record<keyof typeof RESULTADOS_DEL_EVENTO, TonoDeEstado> = {
  OK: 'exito',
  DENEGADO: 'advertencia',
  ERROR: 'peligro',
};

export function ResultadoDelEvento({
  resultado,
}: {
  resultado: keyof typeof RESULTADOS_DEL_EVENTO;
}) {
  return (
    <EtiquetaEstado
      etiqueta={RESULTADOS_DEL_EVENTO[resultado]}
      tono={TONOS_DEL_RESULTADO[resultado]}
    />
  );
}

const TONOS_DEL_ACCESO: Partial<Record<keyof typeof EVENTOS_DE_ACCESO, TonoDeEstado>> = {
  INGRESO_OK: 'exito',
  MFA_OK: 'exito',
  SSO_OK: 'exito',
  INGRESO_FALLIDO: 'advertencia',
  MFA_FALLIDO: 'advertencia',
  SSO_RECHAZADO: 'advertencia',
  BLOQUEO_AUTOMATICO: 'peligro',
  BLOQUEO_MANUAL: 'peligro',
};

export function EventoDeAcceso({ evento }: { evento: keyof typeof EVENTOS_DE_ACCESO }) {
  return (
    <EtiquetaEstado
      etiqueta={nombreDe(EVENTOS_DE_ACCESO, evento)}
      tono={TONOS_DEL_ACCESO[evento] ?? 'neutro'}
    />
  );
}

/** Quién hizo la acción y con qué roles, o «Sistema» si fue una tarea programada. */
export function UsuarioDelEvento({ usuario }: { usuario: FilaDeEvento['usuario'] }) {
  return (
    <span className="block min-w-40">
      {usuario.nombre ?? 'Sistema'}
      {usuario.rol && <span className="block text-xs text-muted-foreground">{usuario.rol}</span>}
    </span>
  );
}

/** Tipo y código del registro afectado. */
export function RegistroDelEvento({ registro }: { registro: FilaDeEvento['registro'] }) {
  if (!registro.tipo) return <span className="text-muted-foreground">—</span>;
  const referencia = registro.folio ?? registro.id;
  return (
    <span className="block min-w-40">
      {nombreDelRegistro(registro.tipo)}
      {referencia && (
        <span className="block text-xs break-all text-muted-foreground">{referencia}</span>
      )}
    </span>
  );
}

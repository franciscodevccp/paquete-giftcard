import Link from 'next/link';

import { FranjaAviso } from '@/components/estructura/franja-aviso';
import { formatearFechaHora } from '@/lib/formato';
import { avisosParaLaFranja, type AvisoDeLaFranja } from '@/server/consultas/mantenciones';
import { registro } from '@/server/registro';

function Aviso({ aviso }: { aviso: AvisoDeLaFranja }) {
  return (
    <li className="[overflow-wrap:anywhere]">
      <span className="font-semibold">
        {aviso.enCurso ? 'Mantención en curso' : 'Mantención programada'}: {aviso.titulo}
      </span>
      , del {formatearFechaHora(aviso.inicio)} al {formatearFechaHora(aviso.fin)}
      {aviso.enCurso ? ' (término estimado)' : ''}.{' '}
      <span className="font-normal">{aviso.mensaje}</span>
    </li>
  );
}

/**
 * Franja de los avisos de mantención (RN-123; docs/06-modulos-y-pantallas.md, regla 10): las
 * mantenciones programadas y en curso, hasta tres por su inicio, para todos los usuarios, también en
 * las pantallas de acceso. Si la consulta falla, la pantalla sigue sin la franja.
 */
export async function FranjaDeMantenciones({ conEnlace = false }: { conEnlace?: boolean }) {
  let datos: Awaited<ReturnType<typeof avisosParaLaFranja>>;
  try {
    datos = await avisosParaLaFranja();
  } catch (error) {
    registro.error({ err: error }, 'No se pudieron leer los avisos de mantención para la franja');
    return null;
  }
  if (datos.total === 0) return null;
  const restantes = datos.total - datos.avisos.length;

  return (
    <FranjaAviso tipo="mantencion">
      <section aria-label="Avisos de mantención" className="mx-auto max-w-5xl space-y-1 text-left">
        <ul className="space-y-1">
          {datos.avisos.map((aviso) => (
            <Aviso key={aviso.id} aviso={aviso} />
          ))}
        </ul>
        {restantes > 0 && (
          <p className="font-normal">
            {restantes === 1
              ? 'Hay 1 mantención más avisada'
              : `Hay ${restantes} mantenciones más avisadas`}
            {conEnlace ? (
              <>
                : véalas en{' '}
                <Link href="/soporte/disponibilidad" className="underline underline-offset-2">
                  Disponibilidad del servicio
                </Link>
                .
              </>
            ) : (
              '.'
            )}
          </p>
        )}
      </section>
    </FranjaAviso>
  );
}

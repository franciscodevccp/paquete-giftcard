import { z } from 'zod';

import type { ConfiguracionDelAlmacenDeRespaldos } from '@/server/almacenamiento/respaldos';
import { ENTORNOS, ErrorDeEntorno, MARCA_SECRETO_DE_EJEMPLO } from '@/server/entorno';

/**
 * Variables del respaldo de la base (docs/07-arquitectura-y-stack.md, «Variables de entorno»). Las
 * recibe solo el servicio `respaldo`, así que no forman parte del entorno de la aplicación, como
 * `DATABASE_URL_TRABAJOS` en el proceso de trabajos. Los mensajes nombran la variable y el problema,
 * nunca su valor.
 */

/** Largo mínimo de `RESPALDO_CLAVE`, como el de los demás secretos de la plataforma. */
export const LARGO_MINIMO_DE_LA_CLAVE_DE_RESPALDO = 32;

/** Un valor vacío cuenta como ausente. */
function vacioComoAusente(valor: unknown): unknown {
  return typeof valor === 'string' && valor.trim() === '' ? undefined : valor;
}

function mensaje(detalle: string) {
  return {
    error: (problema: { input?: unknown }) =>
      problema.input === undefined ? 'es obligatoria' : detalle,
  };
}

const esquema = z
  .object({
    ENTORNO: z.preprocess(
      vacioComoAusente,
      z.enum(ENTORNOS, mensaje(`debe ser ${ENTORNOS.join(', ')}`)),
    ),
    ALMACEN_PROVEEDOR: z.preprocess(
      vacioComoAusente,
      z.enum(['local', 'gcs'], mensaje('debe ser local o gcs')),
    ),
    RESPALDO_CLAVE: z.preprocess(
      vacioComoAusente,
      z
        .string(mensaje('debe ser texto'))
        .trim()
        .min(
          LARGO_MINIMO_DE_LA_CLAVE_DE_RESPALDO,
          `debe tener al menos ${LARGO_MINIMO_DE_LA_CLAVE_DE_RESPALDO} caracteres`,
        ),
    ),
    RESPALDO_RUTA_LOCAL: z.preprocess(vacioComoAusente, z.string().trim().optional()),
    GCS_BUCKET: z.preprocess(vacioComoAusente, z.string().trim().optional()),
    GOOGLE_APPLICATION_CREDENTIALS: z.preprocess(vacioComoAusente, z.string().trim().optional()),
  })
  .superRefine((e, ctx) => {
    if (e.ALMACEN_PROVEEDOR === 'local' && !e.RESPALDO_RUTA_LOCAL) {
      ctx.addIssue({
        code: 'custom',
        path: ['RESPALDO_RUTA_LOCAL'],
        message: 'es obligatoria con ALMACEN_PROVEEDOR=local',
      });
    }
    // Con el bucket, el nombre y la credencial, como en el almacén de documentos.
    for (const variable of ['GCS_BUCKET', 'GOOGLE_APPLICATION_CREDENTIALS'] as const) {
      if (e.ALMACEN_PROVEEDOR === 'gcs' && !e[variable]) {
        ctx.addIssue({
          code: 'custom',
          path: [variable],
          message: 'es obligatoria con ALMACEN_PROVEEDOR=gcs',
        });
      }
    }
    // La clave de .env.example es pública: fuera de desarrollo se exige una propia.
    if (
      e.ENTORNO !== 'desarrollo' &&
      e.RESPALDO_CLAVE.toLowerCase().includes(MARCA_SECRETO_DE_EJEMPLO)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['RESPALDO_CLAVE'],
        message: 'usa el valor de ejemplo; fuera de desarrollo se exige una clave propia',
      });
    }
  });

export type ConfiguracionDeRespaldo = {
  /** `RESPALDO_CLAVE`: con ella se cifran y se leen los respaldos. */
  clave: string;
  almacen: ConfiguracionDelAlmacenDeRespaldos;
};

/** Valida las variables del respaldo. Lanza `ErrorDeEntorno` si falta una o no es válida. */
export function configuracionDeRespaldo(
  variables: Record<string, string | undefined>,
): ConfiguracionDeRespaldo {
  const resultado = esquema.safeParse(variables);
  if (!resultado.success) {
    throw new ErrorDeEntorno(
      resultado.error.issues.map((problema) => `${problema.path.join('.')}: ${problema.message}`),
    );
  }
  const e = resultado.data;
  return {
    clave: e.RESPALDO_CLAVE,
    almacen:
      e.ALMACEN_PROVEEDOR === 'gcs'
        ? { proveedor: 'gcs', bucket: e.GCS_BUCKET ?? '' }
        : { proveedor: 'local', carpeta: e.RESPALDO_RUTA_LOCAL ?? '' },
  };
}

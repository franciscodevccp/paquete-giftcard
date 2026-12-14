import { z } from 'zod';

/**
 * Variables de entorno de la aplicación (docs/07-arquitectura-y-stack.md, «Variables de entorno»).
 *
 * Se validan al arrancar el servidor (src/instrumentation.ts): si falta una obligatoria o una no
 * es válida, la aplicación no inicia. Los mensajes nombran la variable y el problema, nunca su
 * valor, para que ningún secreto llegue a los registros (docs/08-seguridad.md, sección 11).
 *
 * `DATABASE_URL_MIGRACIONES` no está aquí a propósito: la usan solo las migraciones, y el proceso
 * de la aplicación no debe recibir las credenciales del dueño del esquema.
 */

export const ENTORNOS = ['desarrollo', 'demo', 'produccion'] as const;

/** Palabra que llevan los secretos de `.env.example`. Fuera de desarrollo se rechazan. */
export const MARCA_SECRETO_DE_EJEMPLO = 'ejemplo';

/** Secretos que nunca pueden quedar con el valor de ejemplo en la DEMO ni en producción. */
const SECRETOS = [
  'BETTER_AUTH_SECRET',
  'MONITOR_TOKEN',
  'RESEND_API_KEY',
  'FIRMAGOB_API_TOKEN_KEY',
  'FIRMAGOB_SECRETO',
] as const;

const VARIABLES_FIRMAGOB = [
  'FIRMAGOB_URL',
  'FIRMAGOB_API_TOKEN_KEY',
  'FIRMAGOB_SECRETO',
  'FIRMAGOB_ENTIDAD',
  'FIRMAGOB_PROPOSITO',
  'FIRMAGOB_RUN',
] as const;

const PATRON_DOMINIO = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

/** Un valor vacío en el archivo de entorno cuenta como ausente. */
function vacioComoAusente(valor: unknown): unknown {
  return typeof valor === 'string' && valor.trim() === '' ? undefined : valor;
}

/** Mensaje de error que distingue la variable ausente de la variable con un valor inválido. */
function mensaje(detalle: string) {
  return {
    error: (problema: { input?: unknown }) =>
      problema.input === undefined ? 'es obligatoria' : detalle,
  };
}

function obligatoria<T extends z.ZodType>(esquema: T) {
  return z.preprocess(vacioComoAusente, esquema);
}

function opcional<T extends z.ZodType>(esquema: T) {
  return z.preprocess(vacioComoAusente, esquema.optional());
}

const texto = z.string(mensaje('debe ser texto')).trim();
const urlWeb = z.url({ protocol: /^https?$/, ...mensaje('debe ser una URL http o https') });

function listaSeparadaPorComas<T extends z.ZodType<unknown, string>>(elemento: T, detalle: string) {
  return z
    .string()
    .transform((valor) =>
      valor
        .split(',')
        .map((parte) => parte.trim().toLowerCase())
        .filter((parte) => parte !== ''),
    )
    .pipe(z.array(elemento, mensaje(detalle)).min(1, 'no puede estar vacía'));
}

/** Remitente de correo: «correo@dominio» o «Nombre <correo@dominio>». */
const remitente = texto.refine((valor) => {
  const correo = /<([^<>]+)>\s*$/.exec(valor)?.[1] ?? valor;
  return z.email().safeParse(correo.trim()).success;
}, 'debe ser un correo o «Nombre <correo>»');

export const esquemaEntorno = z
  .object({
    ENTORNO: obligatoria(z.enum(ENTORNOS, mensaje(`debe ser ${ENTORNOS.join(', ')}`))),
    APP_URL: obligatoria(urlWeb),
    NEXT_PUBLIC_NOMBRE_PLATAFORMA: obligatoria(texto),

    DATABASE_URL: obligatoria(
      z.url({ protocol: /^postgres(ql)?$/, ...mensaje('debe ser una URL postgresql://') }),
    ),

    BETTER_AUTH_SECRET: obligatoria(texto.min(32, 'debe tener al menos 32 caracteres')),
    BETTER_AUTH_URL: obligatoria(urlWeb),
    SSO_ORIGENES_CONFIABLES: opcional(
      listaSeparadaPorComas(urlWeb, 'debe ser una lista de URL separadas por comas'),
    ),

    ALMACEN_PROVEEDOR: obligatoria(z.enum(['local', 'gcs'], mensaje('debe ser local o gcs'))),
    ALMACEN_RUTA_LOCAL: opcional(texto),
    GCS_BUCKET: opcional(texto),
    GOOGLE_APPLICATION_CREDENTIALS: opcional(texto),

    OCR_PROVEEDOR: obligatoria(
      z.enum(['vision', 'tesseract', 'ninguno'], mensaje('debe ser vision, tesseract o ninguno')),
    ),

    CORREO_PROVEEDOR: obligatoria(
      z.enum(['resend', 'consola'], mensaje('debe ser resend o consola')),
    ),
    RESEND_API_KEY: opcional(texto),
    CORREO_REMITENTE: obligatoria(remitente),
    CORREO_SOPORTE: obligatoria(z.email(mensaje('debe ser un correo válido'))),
    DEMO_DOMINIOS_CORREO_PERMITIDOS: opcional(
      listaSeparadaPorComas(
        z.string().regex(PATRON_DOMINIO, 'no es un dominio válido'),
        'debe ser una lista de dominios separados por comas',
      ),
    ),
    DEMO_TOPE_CORREOS_DIA: opcional(
      z.coerce.number(mensaje('debe ser un número entero mayor que cero')).int().positive(),
    ),
    // Tope diario de subidas de la DEMO, en MB (T14.2). Si falta, rige TOPE_DE_SUBIDAS_INICIAL_MB.
    DEMO_TOPE_SUBIDAS_MB_DIA: opcional(
      z.coerce.number(mensaje('debe ser un número entero mayor que cero')).int().positive(),
    ),

    // `ninguno` desactiva la firma: la DEMO lo usa hasta que T13.3 configure FirmaGob.
    FIRMA_PROVEEDOR: obligatoria(
      z.enum(['firmagob', 'simulada', 'ninguno'], mensaje('debe ser firmagob, simulada o ninguno')),
    ),
    FIRMAGOB_URL: opcional(urlWeb),
    FIRMAGOB_API_TOKEN_KEY: opcional(texto),
    FIRMAGOB_SECRETO: opcional(texto),
    FIRMAGOB_ENTIDAD: opcional(texto),
    FIRMAGOB_PROPOSITO: opcional(texto),
    FIRMAGOB_RUN: opcional(texto),

    MONITOR_TOKEN: obligatoria(texto.min(32, 'debe tener al menos 32 caracteres')),
  })
  .superRefine((e, ctx) => {
    // Variables que pasan a ser obligatorias según el proveedor o el ambiente elegido.
    const exigidas = new Map<keyof typeof e, string[]>();
    const exigir = (variable: keyof typeof e, motivo: string) => {
      exigidas.set(variable, [...(exigidas.get(variable) ?? []), motivo]);
    };

    if (e.ALMACEN_PROVEEDOR === 'local') exigir('ALMACEN_RUTA_LOCAL', 'ALMACEN_PROVEEDOR=local');
    if (e.ALMACEN_PROVEEDOR === 'gcs') {
      exigir('GCS_BUCKET', 'ALMACEN_PROVEEDOR=gcs');
      exigir('GOOGLE_APPLICATION_CREDENTIALS', 'ALMACEN_PROVEEDOR=gcs');
    }
    if (e.OCR_PROVEEDOR === 'vision')
      exigir('GOOGLE_APPLICATION_CREDENTIALS', 'OCR_PROVEEDOR=vision');
    if (e.CORREO_PROVEEDOR === 'resend') exigir('RESEND_API_KEY', 'CORREO_PROVEEDOR=resend');
    if (e.FIRMA_PROVEEDOR === 'firmagob') {
      for (const variable of VARIABLES_FIRMAGOB) exigir(variable, 'FIRMA_PROVEEDOR=firmagob');
    }
    if (e.ENTORNO === 'demo') {
      exigir('DEMO_DOMINIOS_CORREO_PERMITIDOS', 'ENTORNO=demo');
      exigir('DEMO_TOPE_CORREOS_DIA', 'ENTORNO=demo');
    }

    for (const [variable, motivos] of exigidas) {
      if (e[variable] === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: [variable],
          message: `es obligatoria con ${motivos.join(' y ')}`,
        });
      }
    }

    if (e.ENTORNO === 'desarrollo') return;

    // La firma simulada existe solo para desarrollo y pruebas: nunca en la DEMO ni en producción.
    if (e.FIRMA_PROVEEDOR === 'simulada') {
      ctx.addIssue({
        code: 'custom',
        path: ['FIRMA_PROVEEDOR'],
        message: 'la firma simulada solo se permite con ENTORNO=desarrollo',
      });
    }

    // Los secretos de .env.example son públicos: fuera de desarrollo se exige uno propio.
    for (const variable of SECRETOS) {
      if (e[variable]?.toLowerCase().includes(MARCA_SECRETO_DE_EJEMPLO)) {
        ctx.addIssue({
          code: 'custom',
          path: [variable],
          message: 'usa el valor de ejemplo; fuera de desarrollo se exige un secreto propio',
        });
      }
    }
  });

export type Entorno = z.output<typeof esquemaEntorno>;

export type ResultadoEntorno =
  { valido: true; entorno: Entorno } | { valido: false; problemas: string[] };

/** Valida un conjunto de variables. No lee `process.env`: sirve para pruebas y herramientas. */
export function validarEntorno(variables: Record<string, string | undefined>): ResultadoEntorno {
  const resultado = esquemaEntorno.safeParse(variables);
  if (resultado.success) return { valido: true, entorno: resultado.data };
  return {
    valido: false,
    problemas: resultado.error.issues.map(
      (problema) => `${problema.path.join('.') || 'entorno'}: ${problema.message}`,
    ),
  };
}

export class ErrorDeEntorno extends Error {
  constructor(readonly problemas: string[]) {
    super(
      `La configuración del entorno no es válida:\n${problemas.map((p) => `  - ${p}`).join('\n')}`,
    );
    this.name = 'ErrorDeEntorno';
  }
}

let entornoValidado: Entorno | undefined;

/** Entorno validado del proceso. Lanza `ErrorDeEntorno` si la configuración no es válida. */
export function entorno(): Entorno {
  if (!entornoValidado) {
    const resultado = validarEntorno(process.env);
    if (!resultado.valido) throw new ErrorDeEntorno(resultado.problemas);
    entornoValidado = resultado.entorno;
  }
  return entornoValidado;
}

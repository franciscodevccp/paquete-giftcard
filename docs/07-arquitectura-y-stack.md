# Arquitectura y stack

## Resumen

Una sola aplicación Next.js (interfaz y servidor), una base PostgreSQL, un proceso aparte para tareas en segundo plano y un almacén de objetos para los documentos. Sin microservicios. Un solo cliente (el Servicio), sin multi-tenancy.

```
Navegador (escritorio y teléfono)
        │ HTTPS
   Cloudflare (DNS, TLS, protección)
        │
   Proxy inverso (TLS de origen)
        │
   ┌────┴──────────────────────────────┐
   │ Aplicación Next.js                │      ┌──────────────────────────┐
   │  · páginas (Server Components)    │      │ Proceso de trabajos      │
   │  · acciones de servidor           │      │  · alertas (cada hora)   │
   │  · rutas API (descargas, salud)   │      │  · correo, OCR           │
   └────┬───────────────┬──────────────┘      │  · vencimientos, demo    │
        │               │                     └───────────┬──────────────┘
   PostgreSQL 18 ◄──────┼─────────────────────────────────┘
   (datos, colas,       │
    búsqueda)           ├── Almacén de documentos (bucket privado)
                        ├── Google Cloud Vision (OCR)
                        ├── Resend (correo)
                        ├── Microsoft Entra ID (inicio de sesión único)
                        └── FirmaGob (firma electrónica)
```

Por qué esta forma:

- **Requisito A.3 (SaaS) y J.7 (escalar sin cambiar la arquitectura):** los documentos viven fuera del servidor, así que crecer en almacenamiento no toca el servidor. La base y la aplicación se amplían subiendo el plan del servidor.
- **Un equipo de dos personas:** menos piezas, menos puntos de falla y un solo despliegue.
- **PostgreSQL hace tres trabajos** (datos, colas con pg-boss y búsqueda de texto), lo que evita operar Redis o un motor de búsqueda.

## Versiones

Verificadas el 30/11/2026 contra el registro de npm y con auditoría de vulnerabilidades. **Se instalan con la versión exacta, sin `^`, sin `~` y sin `latest`.** El 01/12/2026 se ajustaron `vitest`, `@types/node` y `@types/react` a la última versión con al menos 7 días de publicada, porque las anotadas el 30/11 no cumplían la antigüedad mínima de `docs/08-seguridad.md` (sección 10). El mismo día, Prisma bajó de la 7.10.1 a la 7.9.1, la última cuya CLI tiene procedencia verificable, y por la misma regla de antigüedad `shadcn`, `lucide-react` y `@hookform/resolvers` pasaron a la 4.23.0, la 1.79.0 y la 7.0.9. En T0.4, `rate-limiter-flexible` pasó de la 11.6.2 a la 11.5.0 por la misma regla, y se descartó `next-safe-action`. En T0.6, `pg-boss` pasó de la 12.40.0 a la 12.39.0 por la misma regla, y se agregó `esbuild` para empaquetar el proceso de trabajos. En T1.1, `better-auth` pasó de la 1.7.29 a la 1.7.28 por la misma regla: las notas de la 1.7.29 no traen arreglos de seguridad, y los avisos publicados para la 1.7.x se corrigieron en la 1.7.16 o antes. Para la estructura visual (T0.3) se agregaron `@tailwindcss/postcss`, `cn`, `class-variance-authority` y `tw-animate-css`, que Tailwind 4 y shadcn exigen, y `@types/react-dom`, para los tipos de React DOM.

### Base

| Componente | Versión | Notas |
|---|---|---|
| Node.js | 26 LTS (26.13.1) | LTS desde el 28/10/2026. Se usa la 26.13.1, última versión de seguridad con 7 días de publicada al 01/12/2026. No trae Corepack: en Docker, pnpm se instala aparte |
| pnpm | 12.23.0 | Único gestor de paquetes del proyecto |
| TypeScript | 6.0.3 | Modo estricto. No usar la 7: `typescript-eslint` aún no la admite |
| PostgreSQL | 18.7 | No usar la 19 |

### Aplicación

| Paquete | Versión | Para qué |
|---|---|---|
| `next` | 16.4.6 | Framework. Mínimo seguro 16.4.5. Mantener siempre el último parche |
| `react`, `react-dom` | 19.3.1 | |
| `prisma` (solo desarrollo), `@prisma/client`, `@prisma/adapter-pg` | 7.9.1 | Acceso a datos. Instalar con la versión escrita: la etiqueta `latest` de `prisma` apunta a una versión candidata de la 8. No usar la 7.10.x mientras su CLI se publique sin procedencia (ver «Trampas conocidas») |
| `pg` | 8.23.1 | Controlador de PostgreSQL |
| `pg-boss` | 12.39.0 | Colas y tareas programadas sobre PostgreSQL |
| `zod` | 4.6.7 | Validación de toda entrada |
| `better-auth` | 1.7.28 | Autenticación. Mínimo seguro 1.7.16. Plugins: `admin`, `twoFactor` |
| `@better-auth/sso` | La misma de `better-auth` | Inicio de sesión único (O.1). Se agrega en T13.2, en la versión de `better-auth` vigente en el proyecto |
| `@node-rs/argon2` | 2.2.2 | Hash de contraseñas con Argon2id |
| `rate-limiter-flexible` | 11.5.0 | Límite de peticiones, en la memoria del proceso |
| `pino` | 10.4.0 | Registros del servidor |
| `date-fns` | 4.4.0 | Fechas |

### Interfaz

| Paquete | Versión | Para qué |
|---|---|---|
| `tailwindcss`, `@tailwindcss/postcss` (solo desarrollo) | 4.3.5 | Estilos. `@tailwindcss/postcss` integra Tailwind con Next.js |
| `shadcn` (CLI, solo desarrollo) | 4.23.0 | Componentes copiados al repositorio |
| `radix-ui` | 1.8.1 | Base accesible de los componentes |
| `cn` | 0.5.2 | Combinar clases con `cn()`. Es el paquete oficial de shadcn y reemplaza a `clsx` y `tailwind-merge` |
| `class-variance-authority` | 0.7.1 | Variantes de los componentes de shadcn |
| `tw-animate-css` (solo desarrollo) | 1.4.0 | Animaciones de los componentes de shadcn |
| `lucide-react` | 1.79.0 | Iconos |
| `@tanstack/react-table` | 9.3.1 | Tablas. Aún no se usa: las tablas paginadas se arman en el servidor |
| `react-hook-form`, `@hookform/resolvers` | 7.92.0, 7.0.9 | Formularios |
| `recharts` | 3.11.3 | Gráficos (O.11) |
| `nuqs` | 2.10.3 | Filtros en la URL |
| `sonner` | 2.0.8 | Mensajes de confirmación |

### Archivos y servicios

| Paquete | Versión | Para qué |
|---|---|---|
| `file-type` | 22.3.0 | Detectar el tipo real de un archivo |
| `sharp` | 0.35.6 | Recomprimir imágenes y quitar metadatos |
| `read-excel-file`, `write-excel-file` | 9.3.20, 4.1.1 | Leer y escribir Excel |
| `papaparse` | 5.7.1 | Leer y escribir CSV |
| `pdfmake` | 0.3.15 | Generar PDF en el servidor, con el QR de su código de verificación (T3.4) |
| `qrcode` | 1.5.4 | Códigos QR en pantalla (O.2, O.5). Desde T4.3, el de «Continuar en el teléfono» |
| `fflate` | 0.8.3 | Archivos ZIP (expediente). La entrega de información al término (T10.4) es una carpeta, sin ZIP |
| `@google-cloud/storage` | 9.0.0 | Almacén de documentos |
| `@google-cloud/vision` | 6.2.0 | OCR |
| `tesseract.js` | 7.0.0 | OCR local alternativo |
| `resend` | 6.41.0 | Correo, con plantillas HTML propias |

### Desarrollo

| Paquete | Versión |
|---|---|
| `eslint` | 9.39.5 (no usar la 10: choca con los plugins de `eslint-config-next`) |
| `eslint-config-next` | 16.4.6 |
| `typescript-eslint` | 8.74.0 |
| `prettier` | 3.10.1 |
| `vitest` | 5.1.1 |
| `@playwright/test` | 1.65.1 |
| `tsx` | 4.23.15 |
| `dotenv` | 18.0.10 |
| `esbuild` | 0.28.2 (empaqueta `src/worker.ts` en un solo archivo para la imagen) |
| `@types/node`, `@types/react`, `@types/react-dom` | 26.6.7, 19.3.1, 19.3.0 |
| `@types/papaparse` | 5.5.2 (tipos de `papaparse`, que no los trae; se agregó en T1.3) |

### Descartados

| Paquete | Motivo |
|---|---|
| `xlsx` (npm) | Dos vulnerabilidades altas sin corrección publicada en npm |
| `exceljs` | Sin mantención reciente y con una vulnerabilidad moderada |
| NextAuth / Auth.js 5 | Sigue en beta |
| `pdf-lib`, Puppeteer | Sin mantención, o demasiado pesado para generar comprobantes |
| `next-safe-action` | Descartado el 01/12 (T0.4). Sus middleware dejan el evento de éxito de la bitácora lejos de la transacción del servicio; el cliente de acciones propio aplica el orden completo en un solo lugar |
| `@react-email/components` | Obsoleto |
| TypeScript 7, Prisma 8, ESLint 10, PostgreSQL 19 | Demasiado nuevos o incompatibles con el resto |

**Agregar una dependencia** exige consultarlo antes, verificar su versión y fecha en el registro de npm (al menos 7 días de publicada), pasar `pnpm audit` y anotarla en esta tabla.

## Trampas conocidas de estas versiones

| Tema | Qué hay que saber |
|---|---|
| Next.js 16 | El interceptor de peticiones es `src/proxy.ts`. El archivo `middleware.ts` ya no se usa |
| Next.js 16 | Turbopack es el compilador por defecto |
| Next.js 16 | No usar `use cache`, Cache Components ni el optimizador de imágenes remotas |
| Next.js 16 | `next dev`, `next build` y `next typegen` instalan por su cuenta `typescript`, `@types/react` o `@types/node` si faltan en `package.json`. Revisar `package.json` después de ejecutarlos |
| Next.js 16 | `next dev` escribe un bloque en `AGENTS.md` cuando detecta un agente de programación, y lo repone si se quita. El archivo se sube al repositorio: si `next dev` lo cambia, revisar el cambio y subirlo |
| Next.js 16 | Si `register()` de `instrumentation.ts` lanza un error, el servidor lo registra y sigue corriendo. Para que no inicie hay que terminar el proceso (`src/server/arranque.ts`) |
| Next.js 16 | `forbidden()` responde 403 y muestra el `forbidden.tsx` más cercano, pero sigue siendo experimental: exige `experimental.authInterrupts` en `next.config.mts`. Lo usan las pantallas sin permiso (B.2). Funciona lanzando una excepción: un `try` que la rodee debe dejarla pasar con `unstable_rethrow` |
| Next.js 16 | Las acciones de servidor tienen un límite de tamaño de cuerpo (1 MB por defecto). Por eso los documentos se suben con una ruta API, `POST /api/documentos` (T4.1), que llama a la acción `cargarDocumento` del cliente. Esa ruta queda fuera del `matcher` de `src/proxy.ts`: cuando el proxy cubre una petición, Next.js guarda su cuerpo en memoria y lo corta en 10 MB (`proxyClientMaxBodySize`), así que un archivo de 10 MB llegaría incompleto. La prueba de extremo a extremo de documentos sube uno de 10 MB |
| Prisma 7 | Necesita `prisma.config.ts`. El generador es `prisma-client` y exige `output` |
| Prisma 7 | El cliente se crea con un adaptador (`@prisma/adapter-pg`) |
| Prisma 7 | La CLI `prisma` 7.10.0 y 7.10.1 la publicó la cuenta `prismabot` con un token, sin procedencia SLSA, y `trustPolicy: no-downgrade` la rechaza como posible toma del paquete. Prisma lo cambió a propósito (PR prisma/orm#30035), pero el problema sigue abierto (issue prisma/orm#30850). Se usa la 7.9.1 en los tres paquetes hasta que una versión nueva vuelva a la publicación confiable |
| Prisma 7 | No carga `.env` solo: hay que cargarlo de forma explícita |
| Prisma 7 | `migrate dev` ya no ejecuta `prisma generate` ni la semilla, y la instalación tampoco genera el cliente. `pnpm db:migrar` encadena la generación y `postinstall` genera el cliente al instalar |
| Prisma 7 | `env()` de `prisma/config` falla si la variable no existe, incluso en `prisma generate`. `prisma.config.ts` lee `process.env` para que la generación funcione sin base de datos |
| Prisma 7 | `migrate dev` crea una base sombra, así que el usuario de migraciones necesita `CREATEDB`. Solo en desarrollo: `migrate deploy` no la usa |
| Prisma 7 | `migrate dev` pide confirmación cuando la migración trae un aviso, como un índice único nuevo en una tabla con filas, y sin terminal interactiva falla. Con varios carriles, además, la base sombra puede tardar minutos en crearse y borrarse. En esos casos la migración se escribe a mano en su carpeta, se aplica con `pnpm entorno pnpm exec prisma migrate deploy`, se comprueba con `pnpm entorno pnpm exec prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`, que debe responder que la migración está vacía, y se genera el cliente con `pnpm db:generar` (T4.1) |
| Prisma 7 | La CLI 7.9.1 arrastra dependencias con avisos de seguridad: `effect` y `deepmerge-ts` (por `@prisma/config`), `mysql2` (dos avisos; solo afectan conexiones a MySQL) y `cross-spawn` (por `@prisma/dev`). Se mantiene solo en desarrollo: la imagen de producción no la incluye. Alternativa: forzar versiones corregidas con `overrides` |
| Prisma 7 | Con `@prisma/adapter-pg`, una consulta que lee varias relaciones a la vez (`select` o `include` con dos o más) las pide en paralelo. Dentro de una transacción interactiva van por la misma conexión, y `pg` 8 avisa que lo desaprueba (`pg` 9 lo quitará). En las transacciones, leer las relaciones una por una, como `quitarRol` en `src/server/servicios/roles.ts`. Por lo mismo, varias consultas sobre `tx` no van en un `Promise.all`: van una tras otra, como en `valoresVigentes` de `src/server/servicios/tarjetas.ts`. Lo mismo pasa con un `createMany` que pasa el límite de parámetros de PostgreSQL: Prisma lo divide en partes y las manda en paralelo. Insertar en lotes de 1.000 filas o menos, uno tras otro, como `registrarEnBitacora` en `src/server/auditoria/bitacora.ts` |
| Prisma 7 | La CLI descarga el motor de migraciones la primera vez que lo necesita, así que el script de instalación de `@prisma/engines` queda bloqueado. La imagen que aplique migraciones necesita ese motor: descargarlo al construirla |
| pnpm 12 | Si el archivo de bloqueo y `node_modules` están al día, `pnpm install` no ejecuta el `postinstall` del proyecto. Por eso `pnpm verificar` genera el cliente de Prisma al empezar |
| Vitest 5 | Su configuración importa `tests/entorno-local.mts` con la extensión, y por eso `tsconfig.json` tiene `allowImportingTsExtensions`. Sin extensión, o con un `.ts` en un paquete que no es `"type": "module"`, Vite avisa en cada corrida que su cargador nativo de configuraciones no lo admitirá |
| Better Auth | Sin registro público. Las tablas las genera su herramienta y no se renombran |
| Better Auth | Su CLI es el paquete `auth`, en la misma versión de `better-auth`. `pnpm auth:esquema` (`scripts/generar-esquema-de-auth.mjs`) la ejecuta con las opciones de `src/server/auth-opciones.ts` y deja el identificador como lo guarda PostgreSQL (`gen_random_uuid()` en lugar de `pg_catalog.gen_random_uuid()`); si no, Prisma pediría una migración en cada `migrate dev`. Después: `pnpm db:migrar` |
| Better Auth | No se publica su API HTTP (`/api/auth/*`): el ingreso y el cierre pasan por acciones de servidor que llaman a `auth.api`, con el bloqueo por intentos, el límite por IP y el registro de accesos. Así nadie salta esos controles. El ingreso con Microsoft (T13.2) montará la ruta solo con las rutas que necesite (`disabledPaths` para el resto) |
| Better Auth SSO | Por defecto cualquier usuario autenticado puede registrar proveedores. Hay que limitarlo |
| `sharp` | La versión precompilada no decodifica HEIC |
| shadcn 4.23 | Los componentes de `src/components/ui/` se adaptaron: textos en español, controles de 44 píxeles en pantallas angostas, `SidebarInset` como `<div>`, `PaginationLink` con el `Link` de Next.js, `use-mobile` con `useSyncExternalStore` y `sonner` sin `next-themes`. No usar `shadcn add --overwrite` sobre ellos |
| shadcn 4.23 | La CLI (solo desarrollo) arrastra `minimatch` con dos avisos moderados de `pnpm audit`. No entra en la imagen de producción |
| nuqs 2.10 | Con el adaptador de Next.js, cada `pushState` que no hace nuqs vacía su cola de cambios. Si una pantalla a la que se llegó con un enlace cambia la URL con nuqs en su efecto de montaje, el cambio se pierde: Next.js registra la navegación en el historial después de ese efecto. En ese caso se usa `router.replace` de Next.js, como la tarjeta que llega elegida al asistente de asignación (T3.2) |
| Node.js 26 | Instalar pnpm de forma explícita en el Dockerfile |
| `qrcode` 1.5 | No trae tipos: `src/types/qrcode.d.ts` declara solo `create`, que entrega la matriz de módulos. La pantalla dibuja el código como SVG en el servidor (`src/components/rendiciones/codigo-qr.tsx`), sin `dangerouslySetInnerHTML` (T4.3) |
| `next dev` | Guarda el cliente de Prisma en `globalThis` (`src/server/db.ts`), así que la recarga en caliente no toma el cliente que se generó después de una migración: hay que reiniciar el servidor de desarrollo antes de probar las pantallas (T4.3) |
| `pdfmake` 0.3 | Es CommonJS y no trae tipos: `src/types/pdfmake.d.ts` declara solo lo que usa la plataforma. Corre fuera del empaquetado de Next.js (`serverExternalPackages` en `next.config.mts`). Las fuentes Roboto salen de `pdfmake/build/vfs_fonts.js`, y las políticas de acceso niegan toda URL y todo archivo local: un documento no carga nada de afuera. Con las ligaduras de Roboto, el texto que se copia del PDF pierde letras («verifcación»): se desactivan con `fontFeatures: { liga: false }`. Con la fecha de creación fija, el mismo contenido da el mismo archivo (T3.4) |
| PostgreSQL | Un `CHECK` cuyo resultado es nulo se acepta: con `estado = 'X' AND fecha > inicio`, una fila sin `fecha` pasa. Cada rama exige sus columnas con `IS NOT NULL`, y una división usa `NULLIF` (T10.3; la migración `20261209161937_historial_de_tickets_sin_nulos` corrigió los del historial de tickets) |

**Antes de usar una API de Next.js 16, Prisma 7, Better Auth, pg-boss o FirmaGob, leer su documentación oficial vigente. No programar de memoria:** estas versiones cambiaron respecto de las anteriores.

## Estructura de carpetas

```
.
├── CLAUDE.md                  Instrucciones para Claude Code
├── AGENTS.md                  Aviso para agentes de programación (lo escribe next dev)
├── PROGRESO.md                Estado del proyecto
├── docs/                      Especificación (estos archivos)
│   ├── operacion/             Procedimientos: despliegue, respaldo, recuperación, mantención
│   └── referencias/           Material externo guardado (manual de FirmaGob)
├── .claude/                   Reglas, habilidades y permisos de Claude Code
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── semilla/               Datos ficticios de la demo
├── prisma.config.ts
├── src/
│   ├── app/
│   │   ├── (publico)/         ingresar, recuperar-acceso, restablecer-clave, verificar
│   │   ├── (plataforma)/      inicio, tarjetas, asignaciones, rendiciones, revision, saldos,
│   │   │                      alertas, documentos, reportes, auditoria, soporte,
│   │   │                      administracion, mi-cuenta, ayuda
│   │   └── api/               auth, salud, documentos (descarga), indicadores, exportaciones, plantillas
│   ├── components/
│   │   ├── ui/                Componentes de shadcn (adaptados: ver «Trampas conocidas»)
│   │   ├── comunes/           Tabla paginada, formulario, diálogo con motivo, estado vacío
│   │   ├── estructura/        Menú lateral, barra superior, pie, franjas y páginas de estado
│   │   └── <modulo>/          Componentes propios de cada módulo
│   ├── hooks/                 Hooks de React (use-mobile, de shadcn)
│   ├── server/
│   │   ├── db.ts              Cliente de Prisma (único punto de creación)
│   │   ├── auth.ts            Configuración de Better Auth (y auth-opciones.ts, que define sus tablas)
│   │   ├── acceso.ts          Ingreso, cierre y validación de sesiones. Usa las cabeceras de la petición
│   │   ├── contrasenas.ts     Cambio de contraseña y recuperación de acceso. También usa las cabeceras
│   │   ├── sesion.ts          Contexto del usuario: identidad, permisos y alcance
│   │   ├── claves.ts          Hash de contraseñas con Argon2id
│   │   ├── parametros.ts      Lectura de los parámetros de docs/05, desde la base en cada uso
│   │   ├── configuracion/     Catálogos, estados, transiciones y parámetros que define el código
│   │   ├── permisos/          Catálogo y funciones de verificación
│   │   ├── acciones/          Acciones de servidor por módulo, y `cliente.ts`
│   │   ├── servicios/         Lógica de negocio por módulo
│   │   ├── consultas/         Lecturas para las páginas, siempre con alcance
│   │   ├── auditoria/         Registro de eventos
│   │   ├── almacenamiento/    Interfaz y adaptadores: `gcs.ts`, `local.ts`
│   │   ├── ocr/               Interfaz y adaptadores: `vision.ts`, `tesseract.ts`, extracción de datos
│   │   ├── correo/            Interfaz y adaptadores: `resend.ts`, `consola.ts`, plantillas
│   │   ├── firma/             Interfaz y adaptadores: `firmagob.ts`, `simulada.ts` (solo pruebas)
│   │   ├── pdf/               Plantillas de comprobantes y actas
│   │   ├── reportes/          Definición de cada reporte
│   │   ├── alertas/           Reglas y motor
│   │   ├── trabajos/          Colas y tareas programadas
│   │   ├── respaldo/          Cifrado, verificación y retención de los respaldos de la base
│   │   └── dias-habiles.ts    Cálculo de plazos hábiles
│   ├── lib/                   Formato, validaciones compartidas, RUT, constantes
│   ├── generated/prisma/      Cliente generado. No se edita
│   ├── proxy.ts
│   ├── worker.ts              Punto de entrada del proceso de trabajos
│   └── respaldo.ts            Punto de entrada del respaldo de la base (T8.3)
├── tests/
│   ├── unitarias/
│   ├── integracion/
│   ├── e2e/
│   └── datos/                 Boletas ficticias, archivos de carga de ejemplo
├── scripts/                   Volumen, exportación total, respaldo, restauración, reinicio de demo
└── docker/                    Dockerfile, compose y proxy
```

## Capas y reglas de dependencia

```
Página o componente  →  Acción de servidor  →  Servicio  →  Prisma
        │                                         ↑
        └────────────→  Consulta  ───────────────→┘ (solo lectura)
```

| Capa | Responsabilidad | No puede |
|---|---|---|
| Página (Server Component) | Pedir datos a una consulta y componer la pantalla | Importar Prisma ni escribir datos |
| Componente de cliente | Interacción | Llamar servicios; solo llama acciones |
| Acción (`src/server/acciones/`) | Recibir la entrada y devolver el resultado | Tener lógica de negocio |
| Servicio (`src/server/servicios/`) | Reglas de negocio, transacciones y bitácora | Conocer React, cookies o peticiones |
| Consulta (`src/server/consultas/`) | Lecturas con alcance aplicado | Escribir datos |
| Adaptador | Hablar con un servicio externo detrás de una interfaz | Filtrar detalles del proveedor hacia arriba |

### El cliente de acciones

Todas las acciones se crean con `src/server/acciones/cliente.ts`, que aplica siempre, en este orden:

1. **Sesión:** si no hay sesión válida, rechaza.
2. **Permiso:** la acción declara la clave de permiso que exige. Lo que cualquier usuario hace solo sobre su propia cuenta, como cerrar una de sus sesiones en Mi cuenta, declara `SOBRE_SU_PROPIA_CUENTA` en lugar de una clave, y su servicio trabaja solo con el usuario de la sesión (T1.5).
3. **Validación:** la entrada pasa por un esquema Zod.
4. **Servicio:** recibe la entrada validada y el contexto del usuario. Dentro comprueba el alcance sobre el registro concreto.
5. **Bitácora:** registra el resultado: correcto, denegado o error.
6. **Respuesta:** datos, o un error tipificado con mensaje para el usuario. Nunca una traza técnica.

No se escribe ninguna acción «a mano» fuera de este cliente.

Cómo funciona (T0.4):

- La respuesta es `{ ok: true, datos }` o `{ ok: false, error: { tipo, mensaje, codigo, campos } }`. `campos` trae los errores de validación de cada campo y `codigo` es el código de referencia que el usuario entrega a soporte y que aparece en el registro del servidor.
- Los errores tipificados están en `src/server/errores.ts`. Un servicio lanza `ErrorNoEncontrado`, `ErrorDeNegocio` o `ErrorDeConflicto`; cualquier otro error se responde como «error inesperado», sin detalles.
- El servicio recibe `ctx.tx`, la transacción donde hace todas sus escrituras, y anota con `ctx.anotarEvento()` lo que la bitácora debe guardar (entidad, valores anterior y nuevo). El cliente escribe ese evento en la misma transacción.
- La sesión y la bitácora entran como dependencias del cliente. Desde T1.6 la bitácora escribe en `evento_auditoria` con `registrarEnBitacora` (`src/server/auditoria/bitacora.ts`), la única función que escribe eventos: el cliente le pasa juntos todos los eventos que anotó el servicio (una carga masiva anota uno por fila, y se insertan en lotes de 1.000, uno tras otro, para que conserven el orden de la cadena), y las tareas programadas la llaman con su `tx`. Los rechazos se escriben en una transacción propia.
- Las exportaciones (T1.6) son acciones del cliente, con su permiso, su límite de uso (`exportacion`) y su evento `EXPORTAR`: el servicio lee las filas en la transacción y anota el evento, y la ruta de `src/app/api/exportaciones/` arma el archivo después. Un archivo exportado lleva el título, los filtros, la fecha y hora de emisión y el usuario (RN-127), y hasta 30.000 filas: con más, se pide acotar los filtros. La plantilla de la carga masiva de tarjetas (T2.3) sigue el mismo camino: la acción `descargarPlantillaDeTarjetas` y la ruta `src/app/api/plantillas/carga-de-tarjetas/`. También la descarga de un documento (T3.4): la acción `descargarDocumento` y la ruta `src/app/api/documentos/[id]/`, que desde T4.1 entrega además la vista previa (`?vista`, acción `verDocumento`). La carga de un documento (T4.1) es la acción `cargarDocumento`, que recibe el formulario de la ruta `src/app/api/documentos/` y responde su resultado en JSON.
- Un servicio que hace algo fuera de la base, como guardar un archivo en el almacén, registra antes con `ctx.alDeshacer()` cómo deshacerlo (T4.1). Si la transacción no se confirma, por un rechazo, un error o la bitácora, el cliente ejecuta esos trabajos en orden inverso antes de responder. Si uno falla, queda en el registro del servidor y la respuesta no cambia. Si la transacción se confirma, se descartan. El archivo de un documento se borra solo si ninguna fila de `documento` lo usa (`eliminarArchivoSuelto`, `src/server/servicios/archivos-sueltos.ts`).
- Una acción puede declarar `despues`: un trabajo que corre cuando su transacción ya se confirmó, como generar los documentos de una asignación, de su entrega o de un traspaso (T3.4, O.4). Si falla, se registra y la acción igual responde con éxito, porque la operación ya quedó hecha; el propio trabajo deja su evento y se reintenta cada 10 minutos y al iniciar el servidor (`docs/05-reglas-de-negocio.md`, sección 7).

### Transacciones

Toda operación que toca más de una tabla va en una transacción de Prisma. La escritura en la bitácora va **dentro** de la misma transacción: si la operación falla, no queda evento de éxito; si el evento no se puede escribir, la operación no se confirma.

Una transacción dura como máximo 5 segundos, el plazo de Prisma. Una acción larga declara su propio `tiempoMaximo` en su definición, como las tareas programadas. Las cargas masivas tienen 30 segundos (`PLAZO_DE_LA_CARGA_MASIVA`, en `src/server/servicios/archivos-de-carga.ts`). Con su bitácora, una carga de 5.000 usuarios tarda unos 3,5 segundos en el equipo de desarrollo, un margen corto para el servidor de la DEMO.

### Adaptadores

Cada servicio externo tiene una interfaz y dos implementaciones: la real y una local para desarrollo y pruebas. La variable de entorno elige cuál se usa. Las pruebas nunca llaman a un servicio externo.

| Interfaz | Real | Local |
|---|---|---|
| Almacenamiento | Google Cloud Storage, desde T4.1 (`@google-cloud/storage`). Nunca reemplaza un objeto: guarda con la precondición `ifGenerationMatch: 0`. La interfaz guarda, lee y borra; borrar se usa solo con un archivo cuyo documento no llegó a guardarse | Carpeta en disco. Desde T2.3 existe la interfaz con este adaptador (`src/server/almacenamiento/`), que usa también la DEMO, con el volumen del contenedor `app` |
| OCR | Google Cloud Vision | Tesseract, o ninguno |
| Correo | Resend | Consola y tabla `CorreoEnviado`. Desde T1.2 existe la interfaz con el adaptador de consola: en desarrollo escribe el correo completo; en otro ambiente solo deja constancia, sin el contenido, porque los enlaces de recuperación valen como una contraseña. Desde T7.3, el adaptador de Resend (`CORREO_PROVEEDOR=resend`) y la bandeja de salida; las pruebas usan el adaptador en memoria |
| Firma | FirmaGob | Simulada (solo en pruebas; **nunca** en la DEMO) |

## Tareas en segundo plano

Las ejecuta `src/worker.ts` con pg-boss, en un contenedor aparte que usa la misma imagen.

Cómo funciona (T0.6):

- Cada tarea se registra en `src/server/trabajos/tareas.ts` con su nombre, su horario cron en hora de Chile (`America/Santiago`) y su función. Al arrancar, el proceso crea la cola de cada tarea y la agenda.
- pg-boss guarda sus colas en el esquema `pgboss`, cuyo dueño es el usuario `giftcard_trabajos`: pg-boss crea y borra a diario sus propias particiones e índices, y así esas operaciones no quedan en manos del usuario de la aplicación. El proceso de trabajos usa ese usuario solo para las colas (`DATABASE_URL_TRABAJOS`); los datos los lee y escribe con el de la aplicación (`DATABASE_URL`).
- Cada tarea programada deja una fila en `ejecucion_tarea` por franja, con clave única por tarea y franja: si corre dos veces, la segunda no duplica nada. La fila y el trabajo de la tarea van en una sola transacción. Si la tarea falla, no queda nada y pg-boss la reintenta (dos reintentos, la configuración por defecto de la cola).
- Una tarea diaria usa como franja el inicio del día en hora de Chile (`inicioDelDiaEnChile`, de `src/lib/fechas.ts`), que respeta el cambio de hora. Una tarea larga declara su `tiempoMaximo` de transacción; sin él, rige el de Prisma (5 segundos).
- En la imagen, `esbuild` empaqueta el proceso en `trabajos.mjs`, junto a la salida autónoma de Next.js. Un paquete con binario nativo no se puede empaquetar: `@node-rs/argon2` queda fuera del archivo, y el proceso lo carga desde la salida autónoma, que lo trae porque la aplicación lo usa al ingresar. También quedan fuera `pdfmake`, que lee sus fuentes y sus módulos de Node.js en tiempo de ejecución, y `@google-cloud/storage`, los dos en `serverExternalPackages`. Next.js 16 deja un paquete que la aplicación carga con `import()`, como `@google-cloud/storage`, solo bajo un alias propio (`.next/node_modules/<paquete>-<hash>`), donde el proceso no lo busca: `pnpm construir:trabajos` enlaza cada paquete externo en `node_modules` de la salida autónoma, a la copia que ya trae, y falla si la salida no lo trae. El contenedor `worker` monta el mismo volumen del almacén que la aplicación, porque genera los documentos pendientes. En desarrollo se ejecuta con `pnpm trabajos`, que lee `.env`: debe traer `DATABASE_URL_TRABAJOS`, como `.env.example`.
- Mientras vive, el proceso toca un archivo cada 30 segundos (`/tmp/giftcard-trabajos-vivo` en el contenedor). El chequeo de salud del contenedor revisa que sea reciente, y el despliegue espera a que la aplicación y el proceso de trabajos estén sanos.
- Al recibir la señal de término, deja de tomar trabajos y espera hasta 30 segundos a que termine el que está en curso.

| Tarea | Cuándo | Qué hace |
|---|---|---|
| `sistema.latido` | Cada 15 minutos | Registra que el proceso de trabajos está vivo. Es la tarea de ejemplo de T0.6 |
| `sesiones.cerrar_vencidas` | Cada 15 minutos | Cierra y registra las sesiones vencidas por inactividad o por su vida máxima que nadie volvió a usar (B.3) |
| `alertas.evaluar` | Cada hora | Genera, recuerda y resuelve alertas |
| `tarjetas.vencer` | Diaria, 00:10 | Pasa a Vencida las tarjetas Disponibles, Asignadas o Bloqueadas cuyo vencimiento es anterior a hoy, con su movimiento y su evento en la bitácora a nombre de la plataforma (T2.2, RN-07) |
| `correo.enviar` | Cada 5 minutos | Envía los correos que quedaron en cola en la bandeja de salida y actualiza su estado. Los nuevos salen apenas se confirma su operación (T7.3) |
| `correo.resumen_diario` | Diaria, 08:00 | Envía el resumen de alertas a quien lo eligió |
| `documentos.emitir_pendientes` | Cada 10 minutos | Genera los documentos en PDF que fallaron al confirmar su operación o que faltan, hasta 50 de cada clase por ejecución, fuera de la transacción de la ejecución. Uno que ya existe no se repite (D.5, O.4) |
| `ocr.procesar` | Cola | Lee un documento y guarda el texto y los datos |
| `totales.verificar` | Diaria, 01:00 | Compara los totales guardados con el cálculo desde cero |
| `auditoria.verificar_cadena` | Diaria, 01:30 | Verifica la cadena de huellas de la bitácora (T1.6). Deja el resultado en `ejecucion_tarea` y, si la cadena está alterada, un error en el registro |
| `respaldo.diario` | Diaria, 02:00 | Respaldo cifrado de la base hacia el almacén de respaldos. No la corre este proceso: la lanza el temporizador del servidor, porque `pg_dump` corre en el contenedor de la base (T8.3, «Respaldo y recuperación») |
| `disponibilidad.informe` | Día 1 de cada mes, 00:30 | Genera el informe mensual del mes anterior, si no existe (T10.3) |
| `demo.reiniciar` | Diaria, 03:00, solo en DEMO | Restaura los datos ficticios |

Las horas son de Chile continental. Toda tarea debe poder ejecutarse dos veces sin duplicar efectos.

## Variables de entorno

Se validan con Zod al arrancar: si falta una obligatoria, la aplicación no inicia. El archivo `.env.example` las documenta todas con valores de ejemplo falsos. Los archivos `.env` reales no se suben al repositorio.

| Variable | Para qué |
|---|---|
| `ENTORNO` | `desarrollo`, `demo` o `produccion` |
| `APP_URL` | URL pública |
| `NEXT_PUBLIC_NOMBRE_PLATAFORMA` | Nombre visible de la plataforma |
| `DATABASE_URL` | Conexión de la aplicación (usuario con permisos limitados) |
| `DATABASE_URL_MIGRACIONES` | Conexión para migraciones (usuario dueño del esquema). La leen solo las migraciones: el proceso de la aplicación no la recibe y `src/server/entorno.ts` no la valida |
| `DATABASE_URL_TRABAJOS` | Conexión de pg-boss, con el usuario `giftcard_trabajos`, dueño del esquema `pgboss`. La recibe solo el proceso de trabajos, y la valida al arrancar |
| `DATABASE_URL_PRUEBAS`, `DATABASE_URL_MIGRACIONES_PRUEBAS`, `DATABASE_URL_TRABAJOS_PRUEBAS` | Base de pruebas de integración, con los mismos tres usuarios. Si no están definidas, las pruebas usan las de `.env.example` |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | Autenticación |
| `SSO_ORIGENES_CONFIABLES` | Orígenes de proveedores de identidad permitidos |
| `ALMACEN_PROVEEDOR`, `ALMACEN_RUTA_LOCAL`, `GCS_BUCKET`, `GOOGLE_APPLICATION_CREDENTIALS` | Documentos |
| `OCR_PROVEEDOR` | `vision`, `tesseract` o `ninguno` |
| `CORREO_PROVEEDOR`, `RESEND_API_KEY`, `CORREO_REMITENTE`, `CORREO_SOPORTE` | Correo |
| `DEMO_DOMINIOS_CORREO_PERMITIDOS`, `DEMO_TOPE_CORREOS_DIA` | Límites de correo en la DEMO |
| `FIRMA_PROVEEDOR`, `FIRMAGOB_URL`, `FIRMAGOB_API_TOKEN_KEY`, `FIRMAGOB_SECRETO`, `FIRMAGOB_ENTIDAD`, `FIRMAGOB_PROPOSITO`, `FIRMAGOB_RUN` | Firma electrónica. `FIRMA_PROVEEDOR` es `firmagob`, `simulada` (solo en desarrollo) o `ninguno` (firma desactivada: la DEMO lo usa hasta que T13.3 configure FirmaGob) |
| `MONITOR_TOKEN` | Autoriza la consulta de salud detallada |
| `SEMILLA_ADMINISTRADOR_CORREO`, `SEMILLA_ADMINISTRADOR_CLAVE` | Cuenta del administrador que crea la semilla (`pnpm db:sembrar`). Las lee solo la semilla. Fuera de desarrollo no acepta la contraseña de ejemplo |
| `VERSION_DE_LA_APLICACION` | Commit desplegado. Lo fija el despliegue y lo informa `/api/salud` con `MONITOR_TOKEN`. Opcional |
| `RESPALDO_CLAVE`, `RESPALDO_RUTA_LOCAL` | Respaldo de la base (T8.3): la clave con que se cifran los respaldos, de al menos 32 caracteres, y la carpeta del almacén de respaldos con `ALMACEN_PROVEEDOR=local`. Las recibe solo el servicio `respaldo`, que las valida al arrancar (`src/server/respaldo/entorno.ts`): la aplicación y el proceso de trabajos no las conocen. Fuera de desarrollo, la clave de `.env.example` se rechaza |
| `DEMO_TOPE_SUBIDAS_MB_DIA` | Tope, en MB, de lo que suben todos los usuarios de la DEMO juntos entre un reinicio diario y el siguiente (T14.2). Opcional: si falta, 1.024. Fuera de la DEMO no se usa |

## Base de datos

| Tema | Regla |
|---|---|
| Usuarios | Tres: `giftcard_app`, para la aplicación; `giftcard_migraciones`, dueño de las bases y del esquema `public`; y `giftcard_trabajos`, dueño solo del esquema `pgboss` de las colas. Los crea el script de la base (`docker/postgres/inicializar.sh`) con contraseñas que llegan por variables de entorno, porque una migración no puede llevar contraseñas. El script se puede repetir: corre al crear la base y en cada `pnpm db:levantar` y cada despliegue, para agregar los usuarios nuevos a las bases que ya existen |
| Permisos | Los fija la primera migración. En cada tabla y secuencia nueva, la aplicación puede leer, insertar y actualizar, pero no borrar filas. No puede crear tablas, ni siquiera temporales, ni borrarlas. Una tabla que necesite `DELETE` (por ejemplo, las sesiones de Better Auth) lo recibe en su propia migración. La semilla y el reinicio de la DEMO usan el usuario de migraciones |
| Bitácora | El usuario de la aplicación solo puede insertar y leer en `evento_auditoria` y `registro_acceso`. Un disparador rechaza cualquier `UPDATE` o `DELETE` |
| Migraciones | Siempre con `prisma migrate`. Nunca se edita una migración ya aplicada. Las migraciones destructivas se consultan antes |
| SQL manual | Solo dentro de migraciones (extensiones, índices parciales, disparadores, columna `tsvector`, restricciones `CHECK`), en la búsqueda de documentos, siempre con parámetros, en la lectura de la entrega de información al término (`src/server/entrega/base-de-datos.ts`, solo lectura: ver «Respaldo y recuperación») y en las utilidades de `tests/integracion/` que vacían la base de pruebas o comprueban permisos |
| Desarrollo local | `pnpm db:levantar` levanta PostgreSQL 18.7 con Docker (`docker/compose.desarrollo.yml`) en el puerto 5433 de `127.0.0.1`, con las bases `giftcard` y `giftcard_pruebas`. Usa el 5433 para no chocar con un PostgreSQL instalado en el equipo. Ahí `giftcard_migraciones` puede crear bases, porque `prisma migrate dev` necesita una base sombra. Acepta 300 conexiones, porque hasta tres copias trabajan a la vez, y cada carril de trabajo en paralelo tiene sus bases `giftcard_cN` y `giftcard_cN_pruebas`, que crea `pnpm carril:preparar` (`.claude/rules/trabajo-en-paralelo.md`) |
| Conexiones | Un grupo de conexiones por proceso, dimensionado para un servidor de 2 vCPU |
| Zona horaria | La base guarda UTC. La conversión a hora de Chile ocurre al mostrar |

## Despliegue

Un solo archivo de Docker Compose describe todo. Sirve igual para la DEMO y para producción; cambian las variables.

| Servicio | Imagen | Notas |
|---|---|---|
| `app` | Imagen propia de varias etapas, con salida `standalone` de Next.js | Usuario sin privilegios, sistema de archivos de solo lectura |
| `worker` | La misma imagen, con otro comando | Proceso de trabajos |
| `db` | `postgres:18.7` | Volumen persistente. No expone puerto al exterior |
| `proxy` | Proxy inverso con TLS | Único servicio con puertos públicos |
| `respaldo` | La misma imagen de `app`, con otro comando | No queda corriendo: lo ejecutan los scripts de respaldo y de restauración (T8.3). Sin red y sin los secretos de la aplicación mientras el almacén de respaldos sea local |
| `entrega` | La imagen de la semilla | Solo en la DEMO y a mano: genera la entrega de información al término del contrato (T10.4) |
| `reinicio` | La imagen de la semilla | Solo en la DEMO: lo ejecuta el reinicio diario para registrar el reinicio, comprobar las cuentas de demostración y limpiar el almacén (T14.2) |

| Ambiente | Servidor | Datos | Estado |
|---|---|---|---|
| Desarrollo | Equipo local | Semilla | Desde la fase 0 |
| DEMO | VPS actual de Hostinger, detrás de Cloudflare | Ficticios; reinicio diario | Desde la fase 0. Debe estar operativa del 21/12 hasta la adjudicación |
| Producción | Servidor en Chile (2 vCPU, 8 GB, datacenter en Quilicura) | Reales | Solo si se adjudica |

Reglas de despliegue:

1. **La DEMO se despliega desde la fase 0** y se actualiza al cerrar cada fase. Así los problemas de despliegue aparecen el día 1 y no el día 20.
2. El despliegue es un solo comando documentado en `docs/operacion/despliegue.md`: respalda, aplica migraciones, levanta la versión nueva y comprueba `/api/salud`.
3. Si la comprobación falla, vuelve a la versión anterior.
4. Cloudflare en modo de cifrado completo y estricto. El servidor solo acepta tráfico web.
5. Si el VPS ya usa otro mecanismo de despliegue (el de la demo anterior), se mantiene ese mecanismo y se adapta este documento.

`/api/salud` responde el estado de la aplicación y de la base de datos. Un monitor externo, alojado fuera del servidor, la consulta cada minuto. De ahí sale el informe mensual de disponibilidad (K.14, K.15): desde T10.3, la consulta con el token del monitor guarda su minuto en `chequeo_monitor`, y esa escritura es la comprobación de la base.

Cómo quedó la DEMO (T0.5, aplicando la regla 5):

- El VPS de Hostinger (`vps2`) es compartido con otros proyectos, que usan el nginx del servidor como proxy, con certificados de Let's Encrypt (certbot). La DEMO usa el mismo mecanismo: no lleva el servicio `proxy`.
- Dominio `demo-giftcard.aeroconce.cl`, con el DNS en Cloudflare en modo «Solo DNS», como los demás sitios del servidor. Activar el proxy de Cloudflare (modo completo y estricto) queda para la protección de la DEMO (T14.2).
- La aplicación escucha solo en `127.0.0.1:3070` y la base no publica puertos. Cada servicio (base, aplicación y proceso de trabajos) tiene un límite de memoria, para no afectar a los otros proyectos.
- Las imágenes se construyen en el servidor a partir del commit que se despliega (`scripts/desplegar-demo.sh`). Los secretos viven solo en `/srv/giftcard`, en el servidor.
- La semilla corre en cada despliegue, después de las migraciones, en un contenedor que se borra al terminar: la etapa `semilla` de `docker/Dockerfile`, con el usuario de migraciones y la configuración de la aplicación. La contraseña del administrador la genera el servidor la primera vez y queda solo en `/srv/giftcard/semilla.env`, que solo root puede leer (`docs/operacion/despliegue.md`, «Semilla»).
- nginx entrega la IP del usuario en `X-Real-IP`, y la aplicación solo confía en esa cabecera.
- El procedimiento completo está en `docs/operacion/despliegue.md`.

Protección de la DEMO (T14.2; `docs/09-datos-demo.md`, «Reinicio diario», y `docs/operacion/reinicio-diario.md`):

- **Reinicio diario.** `giftcard-reinicio.timer` corre `/srv/giftcard/reiniciar-demo.sh` a las 03:00 de Chile. El script arma la base `giftcard_siguiente` con los servicios `migraciones` y `semilla` (la variable `BASE_DE_DATOS` de Compose elige la base; si falta, es `giftcard`) y, con el servicio `reinicio` (`pnpm reinicio-demo comprobar`), comprueba que cada cuenta de demostración puede ingresar con la contraseña de `semilla.env`. Copia la medición de disponibilidad mientras la DEMO atiende. Recién entonces detiene el proceso de trabajos y la aplicación, copia los minutos que faltan y los informes de disponibilidad, cambia los nombres de las dos bases en una sola transacción (la del día queda como `giftcard_anterior_aaaammdd_hhmm`) y las vuelve a levantar. Si no quedan sanas, vuelve a la base del día, y la nueva queda como `giftcard_fallida_aaaammdd_hhmm` para revisarla. Al final, el servicio `reinicio` (`pnpm reinicio-demo cerrar`) borra del almacén local los archivos que la base nueva no usa y registra el evento «Reiniciar la DEMO». El reinicio y el despliegue no corren a la vez: los dos toman el candado `/srv/giftcard/operacion.lock`.
- **Página de mantención.** Cuando la aplicación no responde (el reinicio, un cambio de versión o una caída), nginx responde 503 con una página estática que no depende de la aplicación ni de la base (`docker/demo/mantencion.html`, en `/var/www/giftcard/`). La regla es `error_page 502 504 =503` en `docker/demo/nginx-giftcard.conf`, que el despliegue copia a `/etc/nginx/snippets/giftcard-demo.conf` y que el sitio incluye una vez. Los 503 de la propia aplicación (por ejemplo, `/mantencion`) pasan tal cual.
- **IP real detrás de Cloudflare.** El despliegue genera `/etc/nginx/snippets/giftcard-cloudflare.conf` con las direcciones que publica Cloudflare (si no las puede descargar, conserva las anteriores): con el proxy activo, nginx toma la IP del usuario de `CF-Connecting-IP` solo si la petición viene de ellas, y la aplicación la sigue recibiendo en `X-Real-IP`.
- **Buscadores y franja.** Con `ENTORNO=demo`, cada página lleva `noindex` y la franja «Ambiente de demostración con datos ficticios», también las de acceso, y `robots.txt` no permite nada.

## Respaldo y recuperación

| Qué | Cómo | Retención |
|---|---|---|
| Base de datos | Respaldo completo diario, cifrado, hacia el bucket | 35 diarios y 24 mensuales: los respaldos de los últimos 35 días y el primero de cada mes durante 24 meses |
| Documentos | Bucket con versionado de objetos | Todo el contrato |
| Configuración | Repositorio de código y gestor de secretos | |

- El procedimiento de restauración está escrito en `docs/operacion/recuperacion.md` y se ensaya al menos una vez antes del 21/12 (K.21).
- Antes de cada despliegue se toma un respaldo cifrado y verificado, y un volcado sin cifrar para volver atrás rápido. Si no se puede respaldar, no se despliega (K.18).

Cómo funciona (T8.3; el procedimiento está en `docs/operacion/respaldo.md`):

- **Volcado.** Lo hace `pg_dump --format=custom` dentro del contenedor de la base, como superusuario y con la misma versión del servidor: trae los dueños y los permisos de cada objeto, y el esquema de las colas. La imagen de la aplicación no trae el cliente de PostgreSQL 18 (Debian 13 trae el 17, que no vuelca un servidor 18), y agregarlo sería una dependencia nueva. Por eso el respaldo no es una tarea de pg-boss: lo lanza un temporizador de systemd del servidor (`docker/demo/giftcard-respaldo.timer`, cada día a las 02:00 de Chile, y al encender el servidor si esa hora pasó con el servidor apagado), que ejecuta `docker/demo/respaldar.sh`. El despliegue instala el temporizador y lo actualiza.
- **Comprobación del volcado.** `respaldar.sh` lee el volcado completo con `pg_restore` antes de entregarlo. Un volcado truncado no llega al almacén.
- **Cifrado.** El servicio `respaldo` (`src/respaldo.ts`, empaquetado como `respaldo.mjs` en la imagen de la aplicación) cifra con AES-256-GCM y una llave que deriva de `RESPALDO_CLAVE` con scrypt, con sal y vector inicial aleatorios en cada archivo. Usa la biblioteca criptográfica de Node.js, sin dependencias nuevas. GCM autentica el archivo completo: uno alterado, truncado o leído con otra clave no se descifra.
- **Almacén.** El de respaldos (`src/server/almacenamiento/respaldos.ts`) está separado del de documentos, porque los respaldos se listan y se borran al vencer su retención, y los documentos nunca se borran. Con `ALMACEN_PROVEEDOR=local` es una carpeta (`RESPALDO_RUTA_LOCAL`); con `gcs`, la carpeta `respaldos/` del bucket de los documentos (`src/server/almacenamiento/respaldos-gcs.ts`), con subidas reanudables en trozos de 16 MiB y la precondición `ifGenerationMatch: 0`; el servicio pide además `GCS_BUCKET` y `GOOGLE_APPLICATION_CREDENTIALS`. En la DEMO, `docker/demo/respaldo.sh` usa el bucket cuando existe su credencial, con `docker/demo/compose.bucket.yml`. Un archivo se escribe completo antes de publicarse con su nombre, y un nombre nunca se reemplaza.
- **Verificación (K.22).** Cada respaldo se vuelve a leer del almacén y se descifra, y la huella SHA-256 del volcado descifrado se compara con la del volcado original. Solo entonces se guarda su ficha (`<nombre>.json`: fecha, tipo, tamaños y huellas) y se aplica la retención.
- **Retención.** Se conservan los respaldos de los últimos 35 días y el primero de cada mes de Chile durante 24 meses, contando el mes en curso. El resto se borra después de cada respaldo verificado.
- **Clave.** `RESPALDO_CLAVE` vive en el servidor y, además, en el gestor de secretos de la persona: sin ella ningún respaldo se puede leer, tampoco en otro servidor.
- `scripts/exportar-todo.ts` genera la entrega de término de contrato: base en SQL y CSV, documentos con índice, reportes históricos y bitácoras (K.23 a K.27).

Entrega de información al término del contrato (T10.4, K.23 a K.27; el procedimiento está en `docs/operacion/entrega-de-informacion.md`):

- **Paquete.** `pnpm exportar-todo --destino <carpeta>` (`src/server/entrega/`) crea la carpeta `entrega-aaaa-mm-dd-hhmm`, que nunca reemplaza otra, con un `LEEME.txt`, la huella SHA-256 de cada archivo (`indice-de-archivos.csv` y `sumas-sha256.txt`) y la de su índice, que se informa aparte. Es una carpeta y no un ZIP: se comprime con `tar` al entregarla. En el servidor la corre el servicio `entrega` de `docker/demo/compose.yml`, con la imagen de la semilla, el almacén en solo lectura y `/srv/giftcard/entrega` como destino.
- **Una foto de la base.** La base, los datos de los documentos, las bitácoras y la verificación de la cadena salen de una transacción de solo lectura con lectura repetible. Los archivos de los documentos y los reportes se leen después: la entrega se corre sin usuarios conectados.
- **Base de datos (K.24).** El SQL y los CSV se arman desde el catálogo de PostgreSQL, así que una tabla nueva entra sola. El SQL crea los tipos y las tablas, inserta los datos y después agrega las claves primarias, los índices únicos, las restricciones `CHECK` y las claves foráneas; no trae valores por omisión, funciones, disparadores, secuencias, índices de búsqueda ni privilegios. Los CSV siguen RFC 4180 en UTF-8 sin BOM y con CRLF: un nulo va vacío y un texto vacío entre comillas, como `COPY ... CSV`. Un texto que empieza como fórmula lleva un apóstrofo (`docs/08`, sección 4), salvo en los CSV de las tablas con `--valores-exactos`; el SQL trae siempre el texto exacto.
- **Excepción al SQL manual** (tabla «Base de datos»): `src/server/entrega/base-de-datos.ts` lee el catálogo y cada tabla con SQL, porque Prisma no lo hace. Solo lee, dentro de la transacción de solo lectura; los nombres de tablas y columnas salen del catálogo y van entre comillas, los valores van como parámetros, y no recibe texto de un usuario. El resto de la entrega usa Prisma.
- **Lo que no se entrega.** Las sesiones, los enlaces de recuperación, el registro de las migraciones, y el hash de las contraseñas y los tokens de `account` (`TABLAS_EXCLUIDAS` y `COLUMNAS_EXCLUIDAS`). Una prueba exige que toda columna con nombre de credencial quede fuera.
- **Documentos (K.25).** Cada archivo del almacén va a la carpeta de su registro, comparado con su huella, con `documentos/indice.csv`. Uno que falta o no coincide queda marcado y en los problemas, y el script termina con código 1. Un campo nuevo de `Documento` que apunte a otro registro se suma a `VINCULOS_DEL_DOCUMENTO` (`src/server/entrega/documentos.ts`): lo exige una prueba.
- **Reportes (K.26) y bitácoras (K.27).** Cada reporte del catálogo por año, en Excel y en PDF, en partes de 30.000 y 5.000 filas, y cada informe de disponibilidad en PDF. La bitácora y el registro de accesos van con las columnas de sus exportaciones, y los movimientos de las tarjetas, con los nombres de unidades y personas.
- La entrega deja el evento «Exportar» del módulo Soporte en la bitácora, a nombre de la plataforma, con la huella del índice.

## Pruebas

| Tipo | Herramienta | Qué cubre |
|---|---|---|
| Unitarias | Vitest | Cálculo de saldos, máquina de estados, días hábiles, extracción del OCR, validaciones |
| Integración | Vitest con PostgreSQL real | Servicios y acciones: permisos, alcance, transacciones y bitácora |
| Extremo a extremo | Playwright | Los 13 flujos del video, en escritorio y en dos teléfonos simulados |
| Volumen | Script propio | 650 usuarios, 32.500 tarjetas y 39.000 rendiciones (J.1 a J.5) |

- **El nombre de cada prueba empieza con el ID del requisito que cubre:** `E.8 rechaza un gasto que supera el saldo disponible`.
- `pnpm requisitos` lista los ID que todavía no tienen prueba.
- `pnpm verificar` ejecuta lint, tipos y pruebas unitarias y de integración. Debe pasar antes de cerrar cualquier tarea.
- Las pruebas de integración usan la base `giftcard_pruebas` con el usuario de la aplicación. Antes de correr se le aplican las migraciones, y `limpiarBase()` la vacía entre pruebas. Necesitan la base local levantada (`pnpm db:levantar`).
- En un carril de trabajo en paralelo, las pruebas de integración usan `giftcard_cN_pruebas`, y las de extremo a extremo levantan el servidor en el puerto 3000 + N con la base `giftcard_cN` y un proceso (`tests/entorno-local.mts`), porque hasta cinco carriles comparten el equipo. Una copia de trabajo sin carril no corre pruebas.

## Metas de rendimiento

Medidas con los datos de volumen, en el servidor de la DEMO.

| Operación | Meta |
|---|---|
| Abrir un listado paginado | Menos de 1,5 segundos |
| Guardar un gasto | Menos de 1 segundo |
| Indicadores del panel | Menos de 1 segundo |
| Búsqueda de documentos | Menos de 2 segundos |
| Reporte en pantalla | Menos de 5 segundos |
| Exportar 30.000 filas a Excel | Menos de 30 segundos |

## Cuentas y servicios externos

Las crea una persona, no Claude Code. Lista y fechas en `docs/10-plan-de-trabajo.md`, tarea T0.7.

| Servicio | Para qué | Costo en la demo |
|---|---|---|
| Cloudflare | DNS y protección | Gratis |
| Google Cloud: bucket en Santiago | Documentos y respaldos | Centavos |
| Google Cloud Vision | OCR | Gratis hasta 1.000 lecturas al mes |
| Resend | Correo, con el dominio verificado | Plan gratuito |
| Microsoft Entra ID | Directorio de prueba para el inicio de sesión único | Gratis |
| FirmaGob | Ambiente de pruebas | Gratis |
| Monitor externo | Disponibilidad | Servidor que ya se tiene |

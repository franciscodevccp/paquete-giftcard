# Plataforma de gestión de tarjetas Gift Card

Plataforma web (SaaS) para administrar el ciclo de vida de las tarjetas Gift Card del Servicio Nacional de Protección Especializada a la Niñez y Adolescencia: registro, asignación, rendición de gastos, revisión, saldos, reportes y auditoría.

Se construye para la licitación 1177296-26-LE26 de Mercado Público. La oferta cierra el **21/12/2026 a las 15:00** y exige la plataforma funcionando en un ambiente DEMO.

## Alcance

- **130 requisitos obligatorios.** Si falta uno solo, la oferta queda fuera.
- **15 funcionalidades opcionales** (93 de 100 puntos técnicos). La aplicación móvil (O.6) está fuera de alcance: no se construye nada para ella.

## Fuente de verdad

Los requisitos vienen de las bases de la licitación y están transcritos en `docs/`. No inventes requisitos ni los cambies. Lee el documento que corresponda antes de escribir código, y solo ese.

| Necesitas saber | Lee |
|---|---|
| Qué se licita, plazos y cómo se evalúa | `docs/00-contexto-licitacion.md` |
| Los 130 requisitos obligatorios y su criterio de aceptación | `docs/01-requisitos-obligatorios.md` |
| Las opcionales, con su diseño y sus criterios | `docs/02-funcionalidades-opcionales.md` |
| Perfiles, permisos y alcance de datos | `docs/03-roles-y-permisos.md` |
| Entidades, campos y estados | `docs/04-modelo-de-datos.md` |
| Estados, saldos, alertas, flujos y parámetros | `docs/05-reglas-de-negocio.md` |
| Pantallas y rutas de cada módulo | `docs/06-modulos-y-pantallas.md` |
| Stack, versiones, carpetas, capas y despliegue | `docs/07-arquitectura-y-stack.md` |
| Reglas de seguridad y protección de la DEMO | `docs/08-seguridad.md` |
| Datos ficticios, cuentas y casos preparados | `docs/09-datos-demo.md` |
| Fases y tareas (lee solo la sección de tu tarea) | `docs/10-plan-de-trabajo.md` |
| Guion del video y verificación final | `docs/12-guion-video-y-verificacion.md` |
| Supuestos vigentes y dudas abiertas con el Servicio | `docs/13-pendientes-foro.md` |
| Estado de cada requisito | `docs/14-matriz-de-acreditacion.md` |
| Borradores de la oferta: propuesta técnica y credenciales de la DEMO | `docs/oferta/` |
| Cómo avanzan varias sesiones a la vez (carriles) | `.claude/rules/trabajo-en-paralelo.md` |

## Reglas que no se rompen

1. **Cada tarea cita los ID que cubre** (por ejemplo `C.2`, `E.8`, `O.8`). Si un cambio no cubre ningún ID ni sostiene a uno, no se hace sin consultarlo.
2. **Un opcional nunca le quita tiempo a un obligatorio.** Las opcionales integradas (O.4, O.5, O.7 y O.14) se construyen junto con su módulo. Las demás empiezan después del Hito 1.
3. **Nada de maquetas.** Toda pantalla lee y escribe datos reales en la base. Las bases rechazan prototipos e imágenes estáticas.
4. **Los textos visibles usan las palabras de las bases** (nombres de reportes, estados, acciones), para que la comisión reconozca cada requisito al verlo.
5. **Una sola vía para cambiar datos:** el cliente de acciones de `src/server/acciones/cliente.ts`, que aplica sesión, permiso, validación con Zod, servicio y bitácora, en ese orden.
6. **Permiso y alcance se comprueban en el servidor**, en cada acción y en cada consulta. Ocultar un botón no protege nada.
7. **No hay borrado físico** de tarjetas, rendiciones, gastos, documentos, movimientos ni eventos. Se anula con motivo o se versiona.
8. **La bitácora es solo de inserción.** Ningún código la actualiza ni la borra.
9. **Nunca se guarda la clave, el PIN ni el código de canje de una tarjeta.** Tampoco nombres ni RUN de niños, niñas o adolescentes.
10. **Montos como enteros en pesos chilenos.** Fechas en UTC, mostradas en `America/Santiago`.
11. **Dependencias cerradas:** solo las de `docs/07-arquitectura-y-stack.md`, con su versión exacta. Para agregar una, pregunta antes.
12. **No programes de memoria.** Antes de usar una API de Next.js 16, Prisma 7, Better Auth, pg-boss o FirmaGob, consulta su documentación oficial vigente.
13. **Ante una ambigüedad,** revisa `docs/13-pendientes-foro.md`. Si no está resuelta ahí, aplica la opción más configurable, anótala en `PROGRESO.md` y sigue.
14. **No marques una tarea como terminada sin evidencia:** la salida de `pnpm verificar` y las pruebas que cubren sus criterios.
15. **Si una decisión cambia, primero se corrige el documento de `docs/` y después el código.**

## Ciclo de trabajo por tarea

Usa `/siguiente-tarea`. Por decisión de la persona (08/12), se avanza tarea tras tarea sin pedir decisiones ni esperar el visto bueno del plan, verificando siempre. En resumen:

1. Mira el estado en `PROGRESO.md` (cargado al final de este archivo) y toma la primera tarea sin marcar de tu carril (`.claude/rules/trabajo-en-paralelo.md`), salvo que se pida otra.
2. Lee la sección de esa tarea en `docs/10-plan-de-trabajo.md`, sus requisitos y los documentos que indica «Leer antes».
3. Haz un plan breve antes de editar y síguelo sin esperar el visto bueno. Ante una ambigüedad, aplica la regla 13.
4. Implementa en este orden: esquema y migración, servicio, acción, consulta, pantalla y pruebas.
5. Ejecuta `pnpm verificar` y la prueba de extremo a extremo del flujo que cambió, y corrige hasta que pasen.
6. Actualiza `PROGRESO.md` y el estado de los ID en `docs/14-matriz-de-acreditacion.md`.
7. Haz un commit por tarea: `T2.3: carga masiva de tarjetas [C.2, L.5]`.
8. Sigue con la siguiente tarea de tu carril. Detente solo cuando se acabe tu lista, cuando la siguiente dependa de una tarea que no está cerrada, o ante algo que decide la persona: subir a GitHub, desplegar en la DEMO, agregar una dependencia fuera de `docs/07`, borrar datos o una tarea marcada «persona».

Habilidades disponibles: `/siguiente-tarea`, `/revisar-tarea`, `/verificar-requisitos`, `/cerrar-sesion` y `/desplegar-demo`.

## Comandos

- `pnpm dev`: servidor de desarrollo.
- `pnpm verificar`: lint, tipos y pruebas unitarias y de integración. Obligatorio antes de cerrar una tarea.
- `pnpm test:e2e`: pruebas de extremo a extremo con Playwright.
- `pnpm requisitos`: lista los ID de requisitos que todavía no tienen prueba.
- `pnpm db:levantar`: levanta la base de datos local con Docker (PostgreSQL 18.7 en el puerto 5433).
- `pnpm db:migrar`: crea y aplica una migración.
- `pnpm db:generar`: regenera el cliente de Prisma.
- `pnpm db:sembrar`: carga los datos ficticios de la demo.
- `pnpm build`: compilación de producción.
- `pnpm carril:preparar <número>`: prepara la copia de trabajo de una sesión en paralelo, con sus bases y su puerto.
- `pnpm entorno <comando>`: ejecuta un comando con las variables de `.env.example` y, en un carril, con sus bases y su puerto.

## Stack

Node.js 26 LTS, pnpm 12, TypeScript 6.0.3, Next.js 16.4.6 (App Router), React 19.3.1, PostgreSQL 18, Prisma 7.9.1 con `@prisma/adapter-pg`, Better Auth 1.7.29, Zod 4, Tailwind CSS 4, shadcn/ui y pg-boss 12. El detalle y las versiones exactas están en `docs/07-arquitectura-y-stack.md`.

Trampas conocidas:

- **Next.js 16:** el interceptor de peticiones es `src/proxy.ts`, no `middleware.ts`. No uses `use cache` ni Cache Components.
- **Prisma 7:** el cliente se genera en `src/generated/prisma` y se crea con adaptador. Importa siempre desde `src/server/db.ts`. Instala `prisma@7.9.1` con la versión escrita, porque la etiqueta `latest` apunta a una versión candidata. No uses la 7.10.x: su CLI se publicó sin procedencia y pnpm la rechaza.
- **TypeScript 6, no 7:** `typescript-eslint` todavía no admite la 7.
- **ESLint 9, no 10:** la 10 choca con los plugins de `eslint-config-next`.

## Convenciones

- Interfaz y documentación en español de Chile.
- Entidades y estados del dominio en español sin tildes (`Tarjeta`, `Rendicion`, `Gasto`). Código de infraestructura en inglés.
- Server Components por defecto. `'use client'` solo donde haya interacción.
- La lógica de negocio vive en `src/server/servicios/`, nunca en componentes ni en rutas.
- Todo listado pagina en el servidor.
- El nombre de cada prueba empieza con el ID del requisito: `E.8 rechaza un gasto que supera el saldo disponible`.
- Montos con formato `$1.234.567` y fechas `dd-mm-aaaa`.

## Al compactar el contexto

Conserva la tarea en curso con su ID, los archivos modificados, los comandos de verificación y los supuestos anotados.

## Estado actual

@PROGRESO.md

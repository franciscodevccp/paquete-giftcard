# syntax=docker/dockerfile:1
#
# Imagen de la plataforma (docs/07-arquitectura-y-stack.md, «Despliegue»). Se construye desde la raíz
# del repositorio: docker build -f docker/Dockerfile --target aplicacion .
#
# Etapas:
# - dependencias: todas las dependencias y el cliente de Prisma generado.
# - construccion: compila Next.js en modo autónomo (`output: 'standalone'`) y empaqueta el proceso de
#   trabajos y el respaldo de la base, cada uno en un solo archivo (dist/trabajos.mjs y
#   dist/respaldo.mjs).
# - migraciones: aplica las migraciones con la CLI de Prisma. No entra en la imagen de la aplicación.
# - semilla: ejecuta la semilla (`pnpm db:sembrar`) con el código fuente, en cada despliegue de la
#   DEMO después de las migraciones. Tampoco entra en la imagen de la aplicación.
# - aplicacion: solo la salida autónoma, el proceso de trabajos y el respaldo, con un usuario sin
#   privilegios. La aplicación corre con `node server.js`, el proceso de trabajos con
#   `node trabajos.mjs` y el respaldo con `node respaldo.mjs <orden>` (docs/operacion/respaldo.md).

FROM node:26.13.1-trixie-slim AS base
# openssl: Prisma lo usa para elegir su motor de migraciones. pnpm se instala aparte: Node 26 no trae
# Corepack.
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && npm install --global pnpm@12.23.0
ENV PNPM_HOME=/pnpm \
    NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

FROM base AS dependencias
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY prisma ./prisma
# El postinstall genera el cliente de Prisma y descarga el motor de migraciones.
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

FROM dependencias AS construccion
COPY . .
RUN pnpm build && pnpm construir:trabajos

FROM dependencias AS migraciones
USER node
CMD ["pnpm", "exec", "prisma", "migrate", "deploy"]

# La semilla crea los datos con los servicios de la aplicación, así que necesita el código fuente. El
# `COPY` es el mismo de la construcción y reutiliza su capa.
FROM dependencias AS semilla
COPY . .
USER node
CMD ["pnpm", "db:sembrar"]

FROM node:26.13.1-trixie-slim AS aplicacion
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000
WORKDIR /app
# Carpetas del almacén local de documentos y del de respaldos: cada volumen hereda este dueño.
RUN mkdir -p /datos/almacen /datos/respaldos && chown node:node /datos/almacen /datos/respaldos
COPY --from=construccion --chown=node:node /app/.next/standalone ./
COPY --from=construccion --chown=node:node /app/.next/static ./.next/static
COPY --from=construccion --chown=node:node /app/dist/trabajos.mjs ./trabajos.mjs
COPY --from=construccion --chown=node:node /app/dist/respaldo.mjs ./respaldo.mjs
USER node
EXPOSE 3000
CMD ["node", "server.js"]

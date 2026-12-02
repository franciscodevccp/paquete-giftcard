# syntax=docker/dockerfile:1
#
# Imagen de la plataforma (docs/07-arquitectura-y-stack.md, «Despliegue»). Se construye desde la raíz
# del repositorio: docker build -f docker/Dockerfile --target aplicacion .
#
# Etapas:
# - dependencias: todas las dependencias y el cliente de Prisma generado.
# - construccion: compila Next.js en modo autónomo (`output: 'standalone'`).
# - migraciones: aplica las migraciones con la CLI de Prisma. No entra en la imagen de la aplicación.
# - aplicacion: solo la salida autónoma, con un usuario sin privilegios.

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
RUN pnpm build

FROM dependencias AS migraciones
USER node
CMD ["pnpm", "exec", "prisma", "migrate", "deploy"]

FROM node:26.13.1-trixie-slim AS aplicacion
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000
WORKDIR /app
# Carpeta del almacén local de documentos: el volumen hereda este dueño.
RUN mkdir -p /datos/almacen && chown node:node /datos/almacen
COPY --from=construccion --chown=node:node /app/.next/standalone ./
COPY --from=construccion --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
CMD ["node", "server.js"]

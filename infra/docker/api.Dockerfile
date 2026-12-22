# syntax=docker/dockerfile:1.7
# LEXFLOW API image. Build from the repository root:
#   docker build -f infra/docker/api.Dockerfile -t lexflow-api .
# Targets:
#   runtime (default) - production dependencies only, runs as the unprivileged "node" user
#   migrate           - one-off job that applies Prisma migrations as the lexflow_migrator role
# No secrets are baked in: configuration comes from the environment at run time.

ARG NODE_IMAGE=node:24-bookworm-slim

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
# Prisma's query engine needs OpenSSL; ca-certificates for TLS to providers.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/* && corepack enable
WORKDIR /repo

# ---- dependencies (cached until a manifest or the lockfile changes)
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY backend/package.json backend/
RUN pnpm install --frozen-lockfile --filter @lexflow/backend...

# ---- build
FROM deps AS build
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY backend backend
RUN pnpm --filter @lexflow/shared build \
    && pnpm --filter @lexflow/backend exec prisma generate \
    && pnpm --filter @lexflow/backend build

# ---- production dependencies only, installed from the lockfile (never re-resolved, so the
#      release-age guard in pnpm-workspace.yaml and the pinned versions both hold)
FROM base AS prod-deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY backend/package.json backend/
RUN pnpm install --frozen-lockfile --prod --filter @lexflow/backend...
# The generated Prisma client lives next to @prisma/client in the virtual store; copy it from the build stage.
COPY --from=build /repo/node_modules/.pnpm /tmp/build-pnpm
RUN SRC=$(cd /repo/backend && node -p "require('path').relative('/repo/node_modules/.pnpm', require('path').resolve(require.resolve('@prisma/client/package.json'),'../../../.prisma'))") \
    && test -d "/tmp/build-pnpm/$SRC" && rm -rf "/repo/node_modules/.pnpm/$SRC" \
    && cp -r "/tmp/build-pnpm/$SRC" "/repo/node_modules/.pnpm/$SRC" && rm -rf /tmp/build-pnpm
# @prisma/client lists the Prisma CLI and TypeScript as optional peers, so the lockfile pulls them
# into a production install. The runtime only needs the generated client and its query engine:
# drop the CLI, its engines/config packages and TypeScript (smaller image, and the CLI's own
# vulnerable transitive packages are no longer shipped). The migrate target keeps them.
RUN cd /repo/node_modules/.pnpm \
    && rm -rf prisma@* typescript@* @prisma+engines@* @prisma+engines-version@* @prisma+fetch-engine@* \
              @prisma+get-platform@* @prisma+config@* @prisma+debug@* effect@* deepmerge-ts@* \
    && find /repo/node_modules /repo/backend/node_modules -xtype l -delete

# ---- migrate job (has the Prisma CLI; never used to serve traffic)
FROM build AS migrate
WORKDIR /repo/backend
USER node
CMD ["node", "./node_modules/prisma/build/index.js", "migrate", "deploy"]

# ---- runtime
FROM ${NODE_IMAGE} AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates tini \
    && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production APP_PORT=4000 STORAGE_LOCAL_DIR=/data/uploads
WORKDIR /app
COPY --from=prod-deps --chown=node:node /repo /app
COPY --from=build --chown=node:node /repo/packages/shared/dist /app/packages/shared/dist
COPY --from=build --chown=node:node /repo/backend/dist /app/backend/dist
WORKDIR /app/backend
RUN mkdir -p /data/uploads && chown -R node:node /data
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.APP_PORT||4000)+'/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "dist/server.js"]

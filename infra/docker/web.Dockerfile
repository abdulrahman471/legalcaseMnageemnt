# syntax=docker/dockerfile:1.7
# LEXFLOW web image: the Vite build served by unprivileged nginx, with /api proxied to the API.
#   docker build -f infra/docker/web.Dockerfile -t lexflow-web .
# Only public values may be passed as build args (VITE_*). Never pass a secret here: it would be
# compiled into public JavaScript.

ARG NODE_IMAGE=node:24-bookworm-slim

FROM ${NODE_IMAGE} AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY frontend/package.json frontend/
RUN pnpm install --frozen-lockfile --filter @lexflow/frontend...
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY frontend frontend
ARG VITE_SENTRY_DSN=""
ARG VITE_APP_ENV="production"
ENV VITE_SENTRY_DSN=${VITE_SENTRY_DSN} VITE_APP_ENV=${VITE_APP_ENV}
RUN pnpm --filter @lexflow/shared build && pnpm --filter @lexflow/frontend build \
    && find frontend/dist -name '*.map' -delete

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime
# API_UPSTREAM is substituted into the template at container start (nginx image feature).
ENV API_UPSTREAM=http://api:4000
COPY infra/docker/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /repo/frontend/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:8080/healthz >/dev/null || exit 1

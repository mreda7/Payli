# syntax=docker/dockerfile:1.10
# Images deployed to Scaleway Serverless Containers, built from the repository root:
#   docker build --target api -t payli-api .
#   docker build --target web -t payli-web .
# Both listen on port 8080, the Scaleway default.

FROM node:24-alpine AS base
ENV TURBO_TELEMETRY_DISABLED=1 NEXT_TELEMETRY_DISABLED=1
WORKDIR /repo
# pnpm at the version pinned in package.json (`packageManager`).
COPY package.json ./
RUN npm install --global "pnpm@$(node -p "require('./package.json').packageManager.split('@')[1]")"
# Dependencies first, from the lockfile only: this layer stays cached until pnpm-lock.yaml
# changes, whatever the code change (CI layer cache, deploy.yml). The installs below link
# them offline.
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch
COPY . .

# API: Node runs the TypeScript sources directly (type stripping), so there is no build step.
FROM base AS api-build
RUN pnpm install --offline --frozen-lockfile --prod --filter "@payli/api..."

# Only the repository and its node_modules, without the pnpm store.
FROM node:24-alpine AS api
COPY --from=api-build --chown=node /repo /repo
USER node
WORKDIR /repo/apps/api
ENV NODE_ENV=production PORT=8080
EXPOSE 8080
CMD ["node", "--import", "./src/instrument.ts", "src/server.ts"]

FROM base AS web-build
# Inlined into the browser bundle at build time.
ARG NEXT_PUBLIC_SENTRY_DSN NEXT_PUBLIC_SENTRY_ENVIRONMENT NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE
# Sentry release: with the sentry_auth_token secret, the build creates the release and
# uploads the source maps. Without it (previews, local builds), nothing is uploaded.
ARG SENTRY_RELEASE SENTRY_ORG SENTRY_PROJECT_WEB
ENV NEXT_OUTPUT=standalone
RUN pnpm install --offline --frozen-lockfile --filter "@payli/web..."
RUN --mount=type=secret,id=sentry_auth_token,env=SENTRY_AUTH_TOKEN \
    pnpm --filter @payli/web build

# Web: the standalone output holds the server and only the files it needs.
FROM node:24-alpine AS web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=8080 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=web-build --chown=node /repo/apps/web/.next/standalone ./
COPY --from=web-build --chown=node /repo/apps/web/.next/static ./apps/web/.next/static
USER node
EXPOSE 8080
CMD ["node", "apps/web/server.js"]

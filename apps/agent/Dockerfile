# Agent worker image. Build from the REPO ROOT (the monorepo is the build context):
#   docker build -f apps/agent/Dockerfile -t lovable-agent:dev .
#
# Stages:  prepare (prune the monorepo down to what `agent` needs)
#       -> builder (install + compile TypeScript, then keep only production deps)
#       -> runner  (small final image: node + compiled JS + prod node_modules)

FROM node:24-alpine AS base
RUN apk add --no-cache libc6-compat
RUN corepack enable   # gives us the exact pnpm version from package.json "packageManager"
WORKDIR /app

# --- 1. prepare: `turbo prune` keeps only agent + the packages it uses (@repo/shared...)
FROM base AS prepare
RUN apk add --no-cache curl
ARG TURBO_VERSION=2.11.13
RUN set -eu; \
    case "$(uname -m)" in \
      x86_64) target=x86_64-unknown-linux-musl ;; \
      aarch64) target=aarch64-unknown-linux-musl ;; \
      *) echo 'Unsupported architecture' >&2; exit 1 ;; \
    esac; \
    archive="turbo-$TURBO_VERSION-$target.tar.gz"; \
    release="https://github.com/vercel/turborepo/releases/download/v$TURBO_VERSION"; \
    cd /tmp; \
    curl -fsSL "$release/SHA256SUMS" -o SHA256SUMS; \
    curl -fsSL "$release/$archive" -o "$archive"; \
    awk -v name="$archive" '$2 == name && NF == 2 { print }' SHA256SUMS > turbo-checksum; \
    [ "$(wc -l < turbo-checksum)" -eq 1 ]; \
    sha256sum -c turbo-checksum; \
    [ "$(tar -tzf "$archive")" = turbo ]; \
    tar -xzf "$archive" -C /usr/local/bin turbo; \
    chmod 755 /usr/local/bin/turbo; \
    rm SHA256SUMS turbo-checksum "$archive"
COPY . .
RUN turbo prune agent --docker

# --- 2. builder: install deps first (cached until package.json/lockfile change), then build
FROM base AS builder
COPY --from=prepare /app/out/json/ .
RUN pnpm install --frozen-lockfile
COPY --from=prepare /app/out/full/ .
RUN pnpm turbo run build --filter=agent
# Copy agent + its production dependencies (incl. built @repo/shared) into /prod/agent
RUN pnpm deploy --filter=agent --prod --legacy /prod/agent

# --- 3. runner: what actually runs in Kubernetes
FROM node:24-alpine AS runner
ENV NODE_ENV=production
WORKDIR /app
COPY --from=builder --chown=node:node /prod/agent .
USER node
EXPOSE 5000
CMD ["node", "dist/index.js"]

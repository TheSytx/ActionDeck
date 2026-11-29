# Stage 1: Build shared, server, and client + compile native better-sqlite3
FROM node:22-alpine AS builder

RUN apk add --no-cache python3 make g++

WORKDIR /app

COPY package.json tsconfig.base.json ./
COPY shared/package.json ./shared/
COPY server/package.json ./server/
COPY client/package.json ./client/

RUN npm install

COPY shared ./shared
COPY server ./server
COPY client ./client

RUN npm run build

# Stage 2: Minimal production runtime (~50-80 MB RAM)
FROM node:22-alpine AS runner

ARG APP_VERSION=1.0.0

ENV NODE_ENV=production
ENV PORT=3000
ENV HOST=0.0.0.0
ENV DATA_DIR=/app/data
ENV APP_VERSION=${APP_VERSION}

LABEL org.opencontainers.image.title="ActionDeck" \
      org.opencontainers.image.description="Self-hosted, ultra-lightweight GitHub Actions Control Panel" \
      org.opencontainers.image.licenses="Apache-2.0" \
      org.opencontainers.image.source="https://github.com/TheSytx/ActionDeck" \
      org.opencontainers.image.version="${APP_VERSION}"

WORKDIR /app

RUN addgroup -S actiondeck && adduser -S actiondeck -G actiondeck

# Copy workspace manifests, compiled assets, and production node_modules (including native better-sqlite3)
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/shared/package.json ./shared/package.json
COPY --from=builder /app/server/package.json ./server/package.json

COPY --from=builder /app/shared/dist ./shared/dist
COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/client/dist ./client/dist
COPY --from=builder /app/node_modules ./node_modules

RUN npm prune --omit=dev --workspaces=false || true

RUN mkdir -p /app/data && chown -R actiondeck:actiondeck /app/data

USER actiondeck

EXPOSE 3000

VOLUME ["/app/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server/dist/index.js"]

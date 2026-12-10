# Stage 1: Build shared, server, and client bundles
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

# Stage 2: Install strictly server + shared production dependencies & compile native better-sqlite3
FROM node:22-alpine AS prod-deps

RUN apk add --no-cache python3 make g++

WORKDIR /app

COPY package.json ./
COPY shared/package.json ./shared/
COPY server/package.json ./server/

RUN node -e "const fs=require('fs'); const p=JSON.parse(fs.readFileSync('package.json','utf8')); p.workspaces=['shared','server']; delete p.devDependencies; fs.writeFileSync('package.json', JSON.stringify(p, null, 2));" \
  && npm install --omit=dev

# Stage 3: Minimal production runtime (~50-80 MB RAM)
FROM node:22-alpine AS runner

ARG APP_VERSION=1.0.4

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

COPY --from=prod-deps /app/package.json ./package.json
COPY --from=prod-deps /app/shared/package.json ./shared/package.json
COPY --from=prod-deps /app/server/package.json ./server/package.json
COPY --from=prod-deps /app/node_modules ./node_modules

COPY --from=builder /app/shared/dist ./shared/dist
COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/client/dist ./client/dist

# Verify critical runtime ESM modules resolve cleanly at build time
RUN node -e "Promise.all([import('express'), import('better-sqlite3'), import('@actiondeck/shared')]).then(() => console.log('Runtime imports verified'))"

RUN mkdir -p /app/data && chown -R actiondeck:actiondeck /app/data

USER actiondeck

EXPOSE 3000

VOLUME ["/app/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server/dist/index.js"]

# syntax=docker/dockerfile:1

# --- Build stage ---
FROM node:22-alpine AS builder
WORKDIR /app
RUN corepack enable

COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm build

# A one-shot migration image. Invoke it before rolling out API replicas:
# docker compose --profile migrate run --rm migrate
FROM builder AS migrator
CMD ["pnpm", "migration:run"]

# --- Production stage ---
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN corepack enable

COPY --chown=node:node package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --prod

COPY --chown=node:node --from=builder /app/dist ./dist

EXPOSE 3001
USER node
CMD ["node", "dist/main"]

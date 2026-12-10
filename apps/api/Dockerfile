FROM oven/bun:1-alpine AS base
WORKDIR /app

# Copy workspace manifests for reproducible dependency installation
COPY package.json bun.lock ./
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/
COPY apps/receipt-processor/package.json ./apps/receipt-processor/

RUN bun install --frozen-lockfile --production

COPY apps/api/src ./apps/api/src
COPY apps/api/tsconfig.json ./apps/api/

WORKDIR /app/apps/api
ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080

USER bun
CMD ["bun", "src/index.ts"]

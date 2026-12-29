# Build context: repository root (npm workspaces share one lockfile).
FROM node:24-bookworm-slim AS base
# Prisma engines require OpenSSL.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS build
COPY package.json package-lock.json ./
COPY apps/backend/package.json apps/backend/
COPY apps/frontend/package.json apps/frontend/
RUN npm ci --workspace apps/backend --include-workspace-root
COPY database/prisma database/prisma
COPY apps/backend apps/backend
RUN npm run prisma:generate && npm run build -w apps/backend

FROM base AS prod-deps
COPY package.json package-lock.json ./
COPY apps/backend/package.json apps/backend/
COPY apps/frontend/package.json apps/frontend/
RUN npm ci --omit=dev --workspace apps/backend --include-workspace-root

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=prod-deps /app ./
# The generated Prisma client is not part of `npm ci` output.
COPY --from=build /app/node_modules/.prisma node_modules/.prisma
COPY --from=build /app/apps/backend/dist apps/backend/dist
USER node
EXPOSE 3000
CMD ["node", "apps/backend/dist/main"]

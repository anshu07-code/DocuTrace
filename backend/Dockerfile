# syntax=docker/dockerfile:1.7

FROM node:22-bookworm-slim AS base

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

FROM base AS deps

ENV NODE_ENV=development

COPY package.json package-lock.json ./
RUN npm ci --include=dev

COPY prisma ./prisma
RUN npm run db:generate

FROM deps AS build

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# One-shot image for schema migrations, role setup, and the role-permission seed.
FROM build AS migration

ENV NODE_ENV=production

CMD ["sh", "-c", "node scripts/setup-db-roles.mjs && npx prisma migrate deploy && npm run db:seed && node scripts/setup-db-roles.mjs"]

FROM base AS runtime

ENV NODE_ENV=production
ENV PORT=4000

COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
RUN npm prune --omit=dev \
    && npm cache clean --force \
    && chown -R node:node /app

COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --from=build --chown=node:node /app/scripts ./scripts

USER node
EXPOSE 4000

CMD ["node", "dist/server.js"]

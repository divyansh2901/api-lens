FROM node:22-bookworm-slim AS build

WORKDIR /app
ENV DATABASE_URL="postgresql://build:build@127.0.0.1:5432/api_lens"
# Docker Desktop's Linux VM can briefly lag the Windows host clock. Disable
# timestamp validation during image creation so local builds are not blocked
# by Debian metadata being reported as "not valid yet".
RUN apt-get -o Acquire::Check-Date=false -o Acquire::Check-Valid-Until=false update \
  && apt-get install -y --no-install-recommends ca-certificates openssl python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci

COPY prisma ./prisma
COPY prisma.config.ts tsconfig.json ./
COPY src ./src
RUN npm run build

# The migration job needs Prisma CLI, which is a development dependency.
# Keep it in this target and omit it from the API/worker runtime image.
FROM build AS migration
CMD ["npm", "run", "db:deploy"]

FROM node:22-bookworm-slim AS production-dependencies
WORKDIR /app
RUN apt-get -o Acquire::Check-Date=false -o Acquire::Check-Valid-Until=false update \
  && apt-get install -y --no-install-recommends ca-certificates openssl python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN apt-get -o Acquire::Check-Date=false -o Acquire::Check-Valid-Until=false update \
  && apt-get install -y --no-install-recommends ca-certificates openssl libstdc++6 \
  && rm -rf /var/lib/apt/lists/* \
  && groupadd --system app \
  && useradd --system --gid app --home-dir /app app

COPY --from=production-dependencies --chown=app:app /app/node_modules ./node_modules
COPY --from=build --chown=app:app /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=build --chown=app:app /app/dist ./dist
COPY --chown=app:app package.json ./package.json

USER app
EXPOSE 5000
CMD ["node", "dist/server.js"]
